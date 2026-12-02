import { SYSTEM_PROMPT } from "../prompts/system.js";
import { toolPresets } from "../tools/registry.js";
import { AGENT_MODEL } from "../lib/models.js";
import type { ReasoningEffort } from "../lib/model-params.js";

/**
 * Trial-search specialist (intent "trial_search") — new or changed
 * searches only. Questions about already-found trials go to
 * `trial_qa_agent` (configs/trial-qa.config.ts), which keeps more
 * reasoning; this path stays on low/minimal effort for speed.
 */
export const apiAgentConfig = {
  model: process.env.API_AGENT_MODEL ?? AGENT_MODEL,
  temperature: 0.3,
  // Default (medium) reasoning made each api_agent model call take 7-10s;
  // trial matching is mostly argument extraction + summarization.
  reasoningEffort: (process.env.AGENT_REASONING_EFFORT ?? "low") as ReasoningEffort,
  // Summarizing a search result for the chat is near-templated (the Trial
  // Panel shows the results), so skip most reasoning on that call.
  followUpReasoningEffort: (process.env.AGENT_FOLLOWUP_REASONING_EFFORT ?? "minimal") as ReasoningEffort,
  prompt:
    SYSTEM_PROMPT +
    `\n\nAfter a NEW \`trial_search\` returns, reply with exactly one short
sentence in this shape (in the user's language), then stop:
"I found <total> trials matching <applied_filters> — see the Trial Panel to
review them."
Use \`total\` from the tool result when present, otherwise \`count\`.
Include EVERY filter in \`applied_filters\` exactly as given (you may
translate it into the user's language, but never drop, add, or reorder a
filter). If the
result has zero trials, say so in one sentence and suggest broadening the
location or condition. Do not list or describe individual trials unless the
user asked about specific trials.` +
    `\n\nIf the trial-search context has no \`results\` but does have one or
more \`selectedTrials\` (the user pinned specific trial(s) from the Trial
Panel, shown as "Re: <title>" pills on their message), treat the user's
question as scoped ONLY to those pinned trial(s) — answer using just their
data, even if the question itself doesn't name them, instead of running a
new broad search.`,
  tools: toolPresets.trialMatching,
  activityLabel: "Finding matching trials",
  maxCallsPerTool: 1,
  maxCallsByTool: { trial_details: 10 },
  includeActiveTrialSearchContext: true,
  includeUserContext: true,
  inlineSuggestions: true,
};
