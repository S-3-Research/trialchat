export const INTENTION_LABELS = ["knowledge", "trial_matching", "other"] as const;

/**
 * Classifies the user's latest message so `graph.ts` can route to the
 * matching specialist node (`knowledge`, `api_agent`, or `other_questions`).
 */
export const intentionConfig = {
  model: process.env.INTENTION_MODEL ?? "gpt-4o-mini",
  temperature: 0,
  labels: INTENTION_LABELS,
  stateKey: "intent" as const,
  systemPrompt: `Classify the user's latest message into exactly one category:
- "knowledge": general questions about clinical trials, conditions, or the trial process that are NOT about any specific trial (e.g. "What does Phase 2 mean?").
- "trial_matching": the user wants to find, browse, or check for specific clinical trials matching their situation (condition, location, age, etc.), OR asks anything about specific trials already shown/selected in this conversation (eligibility, locations, contacts, phase, comparing or ranking them, "this trial", "the second one", "the closest one", an NCT ID).
- "other": anything else (greetings, small talk, unrelated questions).`,
};
