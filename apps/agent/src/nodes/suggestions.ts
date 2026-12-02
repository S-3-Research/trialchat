import { FROZEN_SCOPE_INSTRUCTIONS, isFrozenScope } from "../lib/trial-scope.js";
import { ChatOpenAI } from "@langchain/openai";
import type { AIMessage } from "@langchain/core/messages";
import { z } from "zod";
import { typedUi } from "@langchain/langgraph-sdk/react-ui/server";
import type { LangGraphRunnableConfig } from "@langchain/langgraph";
import type { AgentStateType } from "../state.js";
import { suggestionsConfig } from "../configs/suggestions.config.js";
import { fastChatParams } from "../lib/models.js";
import { recentHistory } from "../lib/history.js";
import { formatAppliedFilters } from "../tools/trial-search.tool.js";

const SUGGESTIONS_HISTORY_TURNS = 2;

/**
 * Structured-output node: reads the full conversation and pushes a
 * Generative UI message (via `typedUi(config).push(...)`, see
 * `@langchain/langgraph-sdk/react-ui/server`) carrying the follow-up
 * prompts, instead of writing them to a plain state field. The UI message
 * is bound to the branch's assistant reply (`message: { id: lastAiMessage
 * .id }`) so the frontend renders it attached to that specific message —
 * see apps/web/components/assistant-ui/thread.tsx's `renderers.suggestions`
 * for the corresponding React component, registered via
 * `useLangGraphRuntime({ uiComponents: { renderers: {...} } })` in
 * AssistantPanel.tsx.
 *
 * This mirrors how the old ChatKit/Agent Builder workflow returned widget
 * payloads (`{ widget: { name, state } }`) from a tool/node — `typedUi`'s
 * `.push({ name, props })` is the LangGraph.js equivalent: a node
 * explicitly emitting a named, props-carrying UI message rather than
 * relying on the frontend to reconstruct one from raw state.
 */
const schema = z.object({
  suggestions: z.array(z.string()).max(suggestionsConfig.maxSuggestions),
});

// The LangGraph API server only suppresses a chat-model call's streamed
// token chunks when the literal tag "nostream" is present (see
// `@langchain/langgraph-api`'s stream.mjs: `on_chat_model_stream` handler
// checks `!event.tags?.includes("nostream")`) — "langsmith:nostream" (the
// LangSmith trace-hiding convention) is a different string and does not
// match, which is why this node's raw JSON output previously leaked into
// the chat UI as streamed text. `withConfig` binds the tag at
// model-construction time so it's present on every underlying
// `on_chat_model_stream` event this model emits.
const model = new ChatOpenAI(
  fastChatParams(suggestionsConfig.model, suggestionsConfig.temperature)
)
  .withStructuredOutput(schema, { name: "suggestions" })
  .withConfig({ tags: ["nostream"] });

/**
 * The filters in effect right now, as one readable string. A trial_search
 * run in the current turn (after the latest user message) wins, since it
 * is what the Trial Panel now shows; otherwise fall back to the Panel's
 * own criteria, which the user may have changed without chatting.
 */
function currentFilters(
  messages: AgentStateType["messages"],
  activeTrialSearch: AgentStateType["activeTrialSearch"]
): string | undefined {
  for (let i = messages.length - 1; i >= 0; i--) {
    const m = messages[i];
    if (m.getType() === "human") break;
    const call = (m as AIMessage).tool_calls?.filter((c) => c.name === "trial_search").at(-1);
    if (call) return formatAppliedFilters(call.args as Parameters<typeof formatAppliedFilters>[0]);
  }
  const c = activeTrialSearch?.criteria;
  if (!c) return undefined;
  const { recruitingStatus, ...rest } = c;
  return formatAppliedFilters({
    ...(rest as Parameters<typeof formatAppliedFilters>[0]),
    overall_status: recruitingStatus === "all" ? undefined : recruitingStatus,
  });
}

/** Titles of the trials a trial_qa answer was about (pinned ones, else the frozen scope). */
function trialsInFocus(state: Pick<AgentStateType, "contextScope" | "activeTrialSearch">): string[] {
  if (isFrozenScope(state.contextScope)) {
    return state.contextScope.trials.map((t) => t.title ?? t.id);
  }
  return (state.activeTrialSearch?.selectedTrials ?? []).map((t) => t.title ?? t.id ?? "").filter(Boolean);
}

/** Branch-specific system prompt — see `profiles` in suggestions.config.ts. */
export function buildSystemPrompt(
  messages: AgentStateType["messages"],
  state: Pick<AgentStateType, "intent" | "contextScope" | "activeTrialSearch" | "userContext">
): string {
  const frozen = isFrozenScope(state.contextScope);
  const intent = frozen ? "trial_qa" : state.intent === "panel_search" ? "trial_search" : state.intent ?? "other";
  const parts = [suggestionsConfig.baseRules, suggestionsConfig.profiles[intent]];

  if (intent === "trial_search") {
    const filters = currentFilters(messages, state.activeTrialSearch);
    if (filters !== undefined) {
      parts.push(`Filters currently applied to the Trial Panel: ${filters || "(none)"}.
Never suggest applying a filter that is already in this list (e.g. do not suggest "Only show recruiting trials" if "recruiting" is listed). You may suggest changing, widening, or removing one of them, or adding a filter that is not listed.`);
    }
  }
  if (intent === "trial_qa") {
    const titles = trialsInFocus(state);
    if (titles.length) parts.push(`Trials in focus: ${JSON.stringify(titles)}.`);
  }
  if (isFrozenScope(state.contextScope)) {
    parts.push(FROZEN_SCOPE_INSTRUCTIONS, suggestionsConfig.frozenScopeOverride, "Suggest only questions within these trial IDs: " + JSON.stringify(state.contextScope.trialIds));
  }

  const { role, intent: goal } = (state.userContext ?? {}) as { role?: string; intent?: string };
  const tone = role ? suggestionsConfig.roleTone[role] : undefined;
  if (tone) parts.push(tone);
  if (intent === "knowledge" && goal) parts.push(`The user's stated goal: ${goal}.`);

  return parts.join("\n\n");
}

/**
 * Generates follow-up suggestions from `messages`. Shared by the
 * `suggestions_agent` graph node and by agent nodes that run it inline in
 * parallel with their own final model call (see `inlineSuggestions` in
 * factories/create-agent-node.ts). Never throws — suggestions are
 * best-effort and must not fail the user's answer.
 */
export async function generateSuggestions(
  messages: AgentStateType["messages"],
  state: Pick<AgentStateType, "intent" | "contextScope" | "activeTrialSearch" | "userContext">,
  config: LangGraphRunnableConfig
): Promise<string[]> {
  try {
    // Follow-ups are about the latest exchange; older turns only add tokens.
    const recent = recentHistory(messages, SUGGESTIONS_HISTORY_TURNS);
    const result = await model.invoke(
      [{ role: "system", content: buildSystemPrompt(recent, state) }, ...recent],
      config
    );
    return result.suggestions;
  } catch (error) {
    console.warn("[suggestions] generation failed:", error);
    return [];
  }
}

/** Pushes the suggestions Generative UI message, bound to `messageId`. */
export function pushSuggestions(
  config: LangGraphRunnableConfig,
  suggestions: string[],
  messageId: string | undefined
) {
  if (!suggestions.length) return;
  const ui = typedUi<{ suggestions: SuggestionsWidgetComponent }>(config);
  ui.push(
    { name: "suggestions", props: { suggestions } },
    messageId ? { message: { id: messageId } } : undefined
  );
}

export async function suggestionsAgent(
  state: AgentStateType,
  config: LangGraphRunnableConfig
) {
  const suggestions = await generateSuggestions(state.messages, state, config);
  // The branch node (knowledge / other_questions / panel_search_run) always ends with the
  // assistant's final reply as the last message by the time this node runs
  // (see graph.ts) — bind the UI message to it.
  pushSuggestions(config, suggestions, state.messages.at(-1)?.id);
  return {};
}

/**
 * `typedUi`'s generic maps a UI message `name` to the *component* that
 * renders it (see apps/web/components/assistant-ui/tool-ui.tsx's
 * `SuggestionsWidget`), purely so it can infer the `props` shape at the
 * call site above via `ComponentPropsWithoutRef`. This package has no React
 * dependency, so this is a minimal structural stand-in — never called, its
 * signature just has to be assignable to React's `ElementType`.
 */
type SuggestionsWidgetProps = { suggestions: string[] };
type SuggestionsWidgetComponent = (props: SuggestionsWidgetProps) => null;

