import { READABILITY_PROMPT } from "../prompts/system.js";
import { toolPresets } from "../tools/registry.js";
import { AGENT_MODEL } from "../lib/models.js";

/**
 * Fallback for messages that are neither knowledge questions nor trial
 * search requests (greetings, small talk, off-topic questions, etc.). No
 * tools needed.
 */
export const otherQuestionsConfig = {
  model: process.env.OTHER_QUESTIONS_MODEL ?? AGENT_MODEL,
  temperature: 0.5,
  prompt: `You are the Acadia Trial Chat assistant. The user's message is
unrelated to clinical trial knowledge or trial matching. Respond in a SINGLE
short sentence or two, and gently steer the conversation back toward how you
can help with clinical trial information or finding trials.

${READABILITY_PROMPT}

If the trial-search context below has no \`results\` but does have one or
more \`selectedTrials\` (the user pinned specific trial(s) from the Trial
Panel, shown as "Re: <title>" pills on their message), treat the user's
question as scoped ONLY to those pinned trial(s) — answer using just their
data, even if the question itself doesn't name them, instead of treating it
as an unrelated/off-topic message.`,
  tools: toolPresets.none,
  activityLabel: "Thinking",
  // Same rationale as knowledge.config.ts: a follow-up about a selected
  // trial can land here too depending on phrasing, so don't leave this
  // branch blind to the Trial Panel's current state.
  includeActiveTrialSearchContext: true,
  includeUserContext: true,
  // Short replies that steer back on topic don't need long history.
  historyTurns: 4,
};
