import { ToolMessage, type BaseMessage } from "@langchain/core/messages";
import type { ActiveTrialSearchContext, ActiveTrialSearchTrial } from "../types/active-trial-search.js";

/**
 * Model-input views of graph state. The checkpoint keeps everything; these
 * only shrink what a given model call is sent, so a long session doesn't
 * re-send its whole transcript (and every past tool payload) on every turn.
 */

/**
 * The last `turns` user turns (each from a human message up to the next
 * one), so tool calls and their results are never split. Tool results from
 * before the latest user message are replaced with a short stub: the
 * assistant's own answer already summarizes them, and live trial data comes
 * from `activeTrialSearch` instead.
 */
export function recentHistory(messages: BaseMessage[], turns: number): BaseMessage[] {
  let start = messages.length;
  let seen = 0;
  for (let i = messages.length - 1; i >= 0 && seen < turns; i--) {
    if (messages[i].getType() === "human") {
      start = i;
      seen += 1;
    }
  }
  if (seen === 0) return messages;
  let lastHuman = messages.length - 1;
  while (lastHuman >= 0 && messages[lastHuman].getType() !== "human") lastHuman--;
  return messages.slice(start).map((m, i) => (start + i < lastHuman && m.getType() === "tool" ? stubToolResult(m as ToolMessage) : m));
}

function stubToolResult(m: ToolMessage): ToolMessage {
  const name = m.name ?? "tool";
  const hint = name === "trial_search" ? " The current Trial Panel context is the source of truth for results." : "";
  return new ToolMessage({
    id: m.id,
    name: m.name,
    tool_call_id: m.tool_call_id,
    status: m.status,
    content: `[Earlier ${name} result omitted.${hint}]`,
  });
}

/** Map links are long, opaque URLs; only trial Q&A ever quotes them. */
function withoutMapLinks(t: ActiveTrialSearchTrial): ActiveTrialSearchTrial {
  return t.locations ? { ...t, locations: t.locations.map(({ map_link: _, ...l }) => l) } : t;
}

/** Enough to name and tell trials apart, for branches that don't answer trial-detail questions. */
function briefTrial(t: ActiveTrialSearchTrial): ActiveTrialSearchTrial {
  return {
    id: t.id,
    title: t.title,
    recruitment_status: t.recruitment_status,
    phases: t.phases,
    conditions: t.conditions,
    intervention_types: t.intervention_types,
    min_age: t.min_age,
    max_age: t.max_age,
    locations: t.locations?.slice(0, 3).map(({ city, state, country, distance_miles }) => ({ city, state, country, distance_miles })),
  };
}

/**
 * `full`: every field (trial Q&A answers from it). `brief`: identity and
 * headline facts only, plus full detail for pinned trials since the user
 * explicitly asked about those.
 */
export function activeTrialSearchForModel(search: ActiveTrialSearchContext, detail: "full" | "brief") {
  const pinned = search.selectedTrials ?? [];
  return {
    ...search,
    // Pinned trials stand in for the result list (see create-agent-node.ts).
    results: pinned.length ? undefined : search.results.map(detail === "full" ? (t) => t : briefTrial),
    selectedTrials: pinned.length ? pinned.map(detail === "full" ? (t) => t : withoutMapLinks) : undefined,
  };
}
