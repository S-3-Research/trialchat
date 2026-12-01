import { AIMessage, ToolMessage } from "@langchain/core/messages";
import type { LangGraphRunnableConfig } from "@langchain/langgraph";
import type { AgentStateType } from "../state.js";
import {
  formatAppliedFilters,
  searchTrials,
  toModelContent,
  trialSearchSchema,
  type TrialSearchArgs,
} from "../tools/trial-search.tool.js";

/**
 * LLM-free path for the Trial Panel's new-search form, which already has
 * structured criteria: the web app sends them as `config.configurable
 * .search_args` (see apps/web/lib/agentRoute.ts) alongside the readable
 * user message, so there's nothing for a model to interpret.
 *
 * Emits exactly the message shape an LLM-driven `trial_search` produces
 * (AI tool call → ToolMessage with the full result as `artifact` → short
 * reply), so the web app's TrialSearchChatBridge ingests it into the Trial
 * Panel unchanged, the chat shows the usual search step, and later turns
 * see the search in history like any other.
 *
 * Split into two nodes so the tool call streams to the UI (showing the
 * Panel's loading state) before the API request starts; follow-up
 * suggestions come from the regular `suggestions_agent` node afterwards so
 * the reply isn't held back by that model call.
 */

// Matches the Trial Panel's page size (DEFAULT_PAGE_SIZE in apps/web).
const PANEL_PAGE_SIZE = 10;

/**
 * Without a model call this path finishes ~1s faster than the LLM-driven
 * search, so the chat's thinking dots and the Trial Panel's skeleton would
 * barely flash. Pad each step to a minimum so the transitions read the
 * same as a normal search: thinking before the tool call appears, then a
 * visible "searching" phase (the API time counts toward it).
 */
const MIN_THINKING_MS = Number(process.env.PANEL_SEARCH_MIN_THINKING_MS ?? 700);
const MIN_SEARCHING_MS = Number(process.env.PANEL_SEARCH_MIN_SEARCHING_MS ?? 1200);
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Client-supplied, so validated with the tool's own schema; undefined if invalid or empty. */
export function parsePanelSearchArgs(config: LangGraphRunnableConfig): TrialSearchArgs | undefined {
  const parsed = trialSearchSchema.safeParse(config.configurable?.search_args);
  if (!parsed.success || !parsed.data.conditions?.length) return undefined;
  return { ...parsed.data, item_per_page: PANEL_PAGE_SIZE, page: 1 };
}

export async function panelSearchCallNode(_state: AgentStateType, config: LangGraphRunnableConfig) {
  await sleep(MIN_THINKING_MS);
  const args = parsePanelSearchArgs(config)!;
  return {
    messages: [
      new AIMessage({
        id: crypto.randomUUID(),
        content: "",
        tool_calls: [{ id: `call_${crypto.randomUUID().replace(/-/g, "")}`, name: "trial_search", args, type: "tool_call" }],
      }),
    ],
  };
}

function replyFor(result: Awaited<ReturnType<typeof searchTrials>>, args: TrialSearchArgs): string {
  if (!result.success || !("trials" in result)) {
    return "Sorry — the trial search didn't go through. Please try again in a moment.";
  }
  const filters = formatAppliedFilters(args);
  const count = result.total ?? result.count;
  if (!count) {
    return `I didn't find any trials matching ${filters}. Try broadening the location or condition.`;
  }
  return `I found ${count} ${count === 1 ? "trial" : "trials"} matching ${filters} — see the Trial Panel to review them.`;
}

export async function panelSearchRunNode(state: AgentStateType) {
  const call = (state.messages.at(-1) as AIMessage).tool_calls![0];
  const args = call.args as TrialSearchArgs;
  const [result] = await Promise.all([searchTrials(args), sleep(MIN_SEARCHING_MS)]);
  const toolMessage = new ToolMessage({
    tool_call_id: call.id!,
    name: call.name,
    content: JSON.stringify(toModelContent(result, args)),
    artifact: result,
  });
  const reply = new AIMessage({ id: crypto.randomUUID(), content: replyFor(result, args) });
  return { messages: [toolMessage, reply] };
}
