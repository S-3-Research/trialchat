import { RESPONSE_STYLE_PROMPT } from "../prompts/system.js";
import { toolPresets } from "../tools/registry.js";
import { AGENT_MODEL } from "../lib/models.js";
import type { ReasoningEffort } from "../lib/model-params.js";

/**
 * Questions about specific, already-found trials (eligibility, comparison,
 * ranking, locations, an NCT ID, pinned "Re: <title>" trials, frozen
 * bookmark scopes). Split from `api_agent` so the search path can stay on
 * low/minimal reasoning for speed while this path keeps enough reasoning to
 * compare and judge trial details correctly.
 *
 * Tool-less on purpose: it answers only from trial data already in graph
 * state — `activeTrialSearch` (results / pinned `selectedTrials`) or, for
 * frozen bookmark chats, the `contextScope.trials` snapshot — both spliced
 * into the model input by `createAgentNode`. Single model call, no
 * registry round-trip.
 */
export const trialQaConfig = {
  model: process.env.TRIAL_QA_MODEL ?? AGENT_MODEL,
  temperature: 0.3,
  reasoningEffort: (process.env.TRIAL_QA_REASONING_EFFORT ?? "medium") as ReasoningEffort,
  prompt:
    RESPONSE_STYLE_PROMPT +
    `

The user is asking about specific trial(s) that were already found or
selected. Answer ONLY from the trial data provided in the context messages:
the "Current active trial search" context (its \`selectedTrials\` if
present, otherwise its \`results\`), or, in a fixed-scope conversation, the
saved \`trials\` snapshot. You have no tools and cannot look anything up.
- Treat that data as ground truth for "this trial", "the second one", "the
  closest one", etc. Refer to trials by short title and NCT ID.
- NEVER invent, guess, or recall from memory any trial detail (eligibility,
  locations, contacts, intervention, dates, status) that isn't in the data.
  If something needed isn't there, say so briefly and point the user to the
  trial's registry link if one is provided.
- When comparing, ranking, or judging fit, reason over the actual fields
  (e.g. status, phase, age range, \`eligibility_summary\`, conditions,
  locations, match \`reports\`) and the user's stated situation; say which
  criteria are met, unmet, or unknown. Never claim the user definitely
  qualifies — eligibility is confirmed by the study team.
- Show statuses and phases in plain words (e.g. "Active, not recruiting",
  "Phase 3"), not raw enum values.
- If the user wants additional or different trials, tell them you can run
  a new search (they can just ask, e.g. "find more trials near me").
Comparisons or eligibility walk-throughs may use a few short bullets (or a
table, for comparisons of 2+ trials) when that is clearer.

If the trial-search context has no \`results\` but does have one or more
\`selectedTrials\` (the user pinned specific trial(s) from the Trial Panel,
shown as "Re: <title>" pills on their message), treat the user's question
as scoped ONLY to those pinned trial(s).`,
  tools: toolPresets.none,
  activityLabel: "Reviewing trial details",
  includeActiveTrialSearchContext: true,
  activeTrialSearchDetail: "full" as const,
  historyTurns: 6,
  includeUserContext: true,
  inlineSuggestions: true,
};
