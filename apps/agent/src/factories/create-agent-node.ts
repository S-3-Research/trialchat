import { FROZEN_SCOPE_INSTRUCTIONS, isFrozenScope, toolsForTrialScope } from "../lib/trial-scope.js";
import { AIMessage, ToolMessage } from "@langchain/core/messages";
import { tool as makeLangChainTool } from "@langchain/core/tools";
import { ChatOpenAI } from "@langchain/openai";
import type { AgentStateType } from "../state.js";
import type { AgentTool } from "../tools/registry.js";
import { modelParams, reasoningEffortFor, type ReasoningEffort } from "../lib/model-params.js";
import { AGENT_MODEL } from "../lib/models.js";
import { activeTrialSearchForModel, recentHistory } from "../lib/history.js";
import type { LangGraphRunnableConfig } from "@langchain/langgraph";
import { generateSuggestions, pushSuggestions } from "../nodes/suggestions.js";

/**
 * Config for a node built around `model + prompt + tools[]`. Every
 * `AgentTool` is a "function" tool we implement and execute ourselves (see
 * `tools/*.tool.ts`) — including capabilities backed by an OpenAI API under
 * the hood, like `knowledge_base` (OpenAI vector store search) and
 * `web_search` (a standalone Responses API call with the `web_search`
 * built-in tool). Wrapping them as plain function tools — instead of
 * passing OpenAI's hosted Responses API tool definitions straight through
 * to the model — means every tool call/result round-trips through the
 * exact same LangChain tool_call/ToolMessage protocol as `trial_search`,
 * which is what assistant-ui's tool-call UI (`tools.by_name` in
 * `thread.tsx`/`tool-ui.tsx`) actually understands. (An earlier version of
 * this factory tried to pass hosted tool configs straight to the model and
 * reconstruct synthetic tool_call/ToolMessage pairs from
 * `additional_kwargs.tool_outputs` afterwards — that data is
 * undocumented/version-fragile and the assistant-ui version in this repo
 * doesn't render it at all, so it never worked reliably. Don't reintroduce
 * that path; if a use case truly needs an OpenAI-hosted tool passed
 * directly to the model, it needs new frontend support first.)
 */
export type AgentNodeConfig = {
  model?: string;
  temperature?: number;
  // OpenAI reasoning effort for reasoning models; omit to use the model's
  // default. "minimal"/"none" are mapped to whichever the model supports
  // (see `reasoningEffortFor`).
  reasoningEffort?: ReasoningEffort;
  // Reasoning effort for model calls made AFTER a tool result comes back
  // (i.e. summarizing results). Defaults to `reasoningEffort`.
  followUpReasoningEffort?: ReasoningEffort;
  prompt: string;
  tools?: AgentTool[];
  // Caps how many times a single tool name may be *invoked* (not just
  // called) within one node run, across all tool-loop iterations. Once a
  // tool hits the cap, further model-issued calls to it short-circuit
  // with a ToolMessage telling the model to use the result it already has
  // instead of re-invoking. Omit for no per-tool cap (still bounded by
  // MAX_TOOL_ITERATIONS overall).
  maxCallsPerTool?: number;
  maxCallsByTool?: Record<string, number>;
  // When true, splice `state.activeTrialSearch` (if present) in as a
  // system-role context message ahead of the conversation history — see
  // the doc comment on that field in state.ts and `activeTrialSearchDetail`.
  includeActiveTrialSearchContext?: boolean;
  // When true, splice `state.userContext` (if present/non-empty) in as a
  // system-role context message — see the doc comment on that field in
  // state.ts. Staged by `IntakeContextBridge.tsx` from the one-time
  // intake form (role/intent/response_style), so the model can adjust
  // tone/detail without re-asking or bloating persisted message history.
  includeUserContext?: boolean;
  // When true, this node generates the follow-up suggestions itself instead
  // of the downstream `suggestions_agent` node (graph.ts must then route
  // this node straight to END). Generation starts as soon as the first
  // tool results are in and runs in parallel with the final model call,
  // rather than serially after it.
  inlineSuggestions?: boolean;
  // How many recent user turns of history the model sees (see
  // `recentHistory`). Defaults to DEFAULT_HISTORY_TURNS.
  historyTurns?: number;
  // How much of `activeTrialSearch` to send: "full" for the branch that
  // answers trial-detail questions (trial_qa), "brief" (the default)
  // elsewhere — see `activeTrialSearchForModel`.
  activeTrialSearchDetail?: "full" | "brief";
};

const MAX_TOOL_ITERATIONS = 4;
const DEFAULT_HISTORY_TURNS = 8;

export function createAgentNode(config: AgentNodeConfig) {
  const agentTools = config.tools ?? [];

  // The answer-facing branches (knowledge/api_agent/trial_qa_agent/other_questions)
  // run on a reasoning-capable model via OpenAI's Responses API so we can
  // surface a real `reasoning.summary` on the AIMessage (used to drive a
  // ChatKit-style "Thought for Ns" UI via assistant-ui's GroupedParts).
  // `reasoning`/`useResponsesApi` are silently ignored for non-reasoning
  // models, so this only takes effect when `config.model` is a reasoning
  // model (e.g. gpt-5-mini) — see configs/*.config.ts.
  const modelName = config.model ?? AGENT_MODEL;
  const makeModel = (effort?: ReasoningEffort) =>
    new ChatOpenAI({
      ...modelParams(modelName, config.temperature ?? 0.3),
      useResponsesApi: true,
      reasoning: { summary: "detailed", ...(effort ? { effort: reasoningEffortFor(modelName, effort) } : {}) },
    });
  const base = makeModel(config.reasoningEffort);
  const followUpBase =
    config.followUpReasoningEffort && config.followUpReasoningEffort !== config.reasoningEffort
      ? makeModel(config.followUpReasoningEffort)
      : base;
  return async function agentNode(state: AgentStateType, runConfig: LangGraphRunnableConfig) {
    const frozen = isFrozenScope(state.contextScope);
    const langChainTools = toolsForTrialScope(agentTools, state.contextScope).map((t) => {
      const toModelContent = t.toModelContent;
      return toModelContent
        ? makeLangChainTool(
            async (args: unknown) => {
              const full = await t.execute(args);
              return [JSON.stringify(toModelContent(full, args)), full];
            },
            { name: t.name, description: t.description, schema: t.schema, responseFormat: "content_and_artifact" }
          )
        : makeLangChainTool(t.execute, { name: t.name, description: t.description, schema: t.schema });
    });
    const bind = (m: ChatOpenAI) =>
      langChainTools.length ? m.bindTools(langChainTools, { parallel_tool_calls: true }) : m;
    const model = bind(base);
    const followUpModel = followUpBase === base ? model : bind(followUpBase);
    const toolsByName = new Map(langChainTools.map((t) => [t.name, t]));
    const messages: Array<{ role: "system"; content: string } | AgentStateType["messages"][number]> = [
      { role: "system" as const, content: config.prompt },
    ];

    // Full-fidelity trial-search context (see state.ts's doc comment on
    // `activeTrialSearch`): spliced in as a *local* variable only, right
    // before this invoke's `state.messages` — never returned from this
    // function, so it never gets appended to the persisted message
    // history. Each turn re-reads whatever the web app most recently
    // staged, so a long session doesn't accumulate N stale snapshots; it
    // always sees exactly one, the current one (or none, if the user
    // hasn't searched yet).
    if (!frozen && config.includeActiveTrialSearchContext && state.activeTrialSearch) {
      const selectedTrials = (
        state.activeTrialSearch as { selectedTrials?: unknown[] }
      ).selectedTrials;
      messages.push({
        role: "system" as const,
        content:
          "Current active trial search (from the user's Trial Panel, may have been changed directly in the panel without a chat message — treat this as ground truth for 'this search'/'these results'/'this trial'):\n" +
          JSON.stringify(activeTrialSearchForModel(state.activeTrialSearch, config.activeTrialSearchDetail ?? "brief"), null, 2) +
          (selectedTrials?.length
            ? "\n\nIMPORTANT: the user has pinned the trial(s) above in `selectedTrials` (shown in the UI as \"Re: <trial title>\" pills on their message composer). If their next message doesn't otherwise name a different trial or ask to start a new search, treat it as scoped ONLY to these pinned trial(s) — answer using just their data, don't fall back to summarizing the full `results` list."
            : ""),
      });
    }

    if (!frozen && config.includeUserContext && state.userContext && Object.keys(state.userContext).length > 0) {
      messages.push({
        role: "system" as const,
        content:
          "User context (collected once via a short intake form; treat as a soft preference, not a hard constraint):\n" +
          JSON.stringify(state.userContext, null, 2) +
          `

Adjust tone and detail level to match, for EVERY response in this
conversation (not just the first). These preferences only change length
and depth; they never override the plain-language and layout rules in your
instructions, except that role=clinician may use clinical terminology:
- role=clinician: use clinical/technical terminology freely (e.g. exact
  phase, mechanism of action, eligibility criteria wording), skip basic
  explanations of medical terms. Keep the same clean layout.
- role=user or role=caregiver (or absent): keep the plain-language rules
  above; warmer, more reassuring tone.
- response_style=concise: even shorter — one or two sentences or a few
  bullets, no filler.
- response_style=balanced: the default short, well-laid-out answer.
- response_style=verbose: fuller explanations with more context and
  caveats, but still plain language, short paragraphs and bullets — never
  a wall of text.
- If a field is absent, don't guess — fall back to the default.`,
      });
    }

    if (frozen) {
      // map_link URLs are long and useless for answering — keep the prompt lean.
      messages.push({ role: "system", content: FROZEN_SCOPE_INSTRUCTIONS + "\n" + JSON.stringify(state.contextScope, (key, value) => (key === "map_link" ? undefined : value)) });
    }
    messages.push(...recentHistory(state.messages, config.historyTurns ?? DEFAULT_HISTORY_TURNS));

    let response = (await model.invoke(messages)) as AIMessage;
    const newMessages: (AIMessage | ToolMessage)[] = [response];

    const callCounts = new Map<string, number>();
    let suggestionsPromise: Promise<string[]> | undefined;

    let iterations = 0;
    while (response.tool_calls?.length && iterations < MAX_TOOL_ITERATIONS) {
      iterations += 1;
      const toolMessages = await Promise.all(
        response.tool_calls.map(async (call) => {
          const t = toolsByName.get(call.name);
          if (!t) {
            return new ToolMessage({
              tool_call_id: call.id!,
              content: `Unknown tool: ${call.name}`,
            });
          }
          const count = callCounts.get(call.name) ?? 0;
          const limit = config.maxCallsByTool?.[call.name] ?? config.maxCallsPerTool;
          if (limit && count >= limit) {
            // Marked via `artifact` (LangChain's UI-only, non-model-visible
            // payload on ToolMessage — round-trips to the frontend as
            // `part.artifact`, see convertLangChainMessages.js) rather than
            // baked into `content`, so the frontend can tell "the model was
            // rejected for exceeding maxCallsPerTool" apart from a real
            // tool result and skip rendering a spurious extra timeline
            // step for it (see tool-ui.tsx's `useThinkingSteps`) — the
            // model still sees the corrective text in `content` either way.
            return new ToolMessage({
              tool_call_id: call.id!,
              content: `${call.name} has already been called the maximum number of times (${limit}) for this request. Use the results you already have to answer the user instead of calling it again.`,
              artifact: { rejected: true },
            });
          }
          callCounts.set(call.name, count + 1);
          const result = (await t.invoke(call)) as ToolMessage;
          return result;
        })
      );
      newMessages.push(...toolMessages);

      if (config.inlineSuggestions && !suggestionsPromise) {
        suggestionsPromise = generateSuggestions([...state.messages, ...newMessages], state, runConfig);
      }

      response = (await followUpModel.invoke([...messages, ...newMessages])) as AIMessage;
      newMessages.push(response);
    }

    if (config.inlineSuggestions) {
      // No tool call this turn: nothing to overlap with, so generate after
      // the reply (same as the standalone suggestions_agent node).
      const suggestions = await (suggestionsPromise ??
        generateSuggestions([...state.messages, ...newMessages], state, runConfig));
      // Bind to a stable id: the messages reducer would otherwise assign a
      // fresh one after this node returns.
      response.id ??= crypto.randomUUID();
      pushSuggestions(runConfig, suggestions, response.id);
    }

    return {
      messages: newMessages,
    };
  };
}

