import { createClassifierNode } from "../factories/create-classifier-node.js";
import { INTENTION_LABELS, intentionConfig } from "../configs/intention.config.js";

import { isFrozenScope } from "../lib/trial-scope.js";
import { parsePanelSearchArgs } from "./panel-search.js";
import type { AgentStateType, Intent } from "../state.js";
import type { LangGraphRunnableConfig } from "@langchain/langgraph";

const classify = createClassifierNode(intentionConfig);

/**
 * Per-run routing hint (`config.configurable.route`) sent by UI actions
 * whose destination is already known — e.g. the Match modal ("trial_search")
 * or a trial card's Ask presets ("trial_qa") — so they skip the classifier
 * call. Lives in run config, not graph state, so it never persists to
 * later turns. Client-supplied, hence allowlisted.
 *
 * LangGraph persists a run's `configurable` on the thread and merges it into
 * later runs, so a hint only counts for the message it was sent with
 * (`route_message_id` must match the latest message).
 *
 * "panel_search" (the Trial Panel's new-search form) additionally carries
 * structured `trial_search` args and skips the LLM entirely; if those args
 * don't validate it degrades to the LLM-driven "trial_search" branch, which
 * can still read the user's message.
 */
function routeHint(state: AgentStateType, config: LangGraphRunnableConfig): Intent | undefined {
  const { route, route_message_id } = config.configurable ?? {};
  if (!route_message_id || state.messages.at(-1)?.id !== route_message_id) return undefined;
  if (route === "panel_search") return parsePanelSearchArgs(config) ? "panel_search" : "trial_search";
  return (INTENTION_LABELS as readonly string[]).includes(route) ? (route as Intent) : undefined;
}

export async function intentionNode(state: AgentStateType, config: LangGraphRunnableConfig) {
  // Scoped chats discuss a fixed trial set, so they always use the trial Q&A
  // specialist with a restricted per-run tool set — no hint can override it.
  if (isFrozenScope(state.contextScope)) return { intent: "trial_qa" as const };
  const hinted = routeHint(state, config);
  if (hinted) return { intent: hinted };
  return classify(state, config);
}
