export const INTENTION_LABELS = ["knowledge", "trial_search", "trial_qa", "other"] as const;

/**
 * Classifies the user's latest message so `graph.ts` can route to the
 * matching specialist node (`knowledge`, `api_agent`, `trial_qa_agent`, or
 * `other_questions`).
 */
export const intentionConfig = {
  model: process.env.INTENTION_MODEL ?? "gpt-4o-mini",
  temperature: 0,
  labels: INTENTION_LABELS,
  stateKey: "intent" as const,
  systemPrompt: `Classify the user's latest message into exactly one category:
- "knowledge": general questions about clinical trials, conditions, or the trial process that are NOT about any specific trial (e.g. "What does Phase 2 mean?").
- "trial_search": the user wants to find, browse, or check for clinical trials matching their situation, or to start/change/refine/broaden/narrow a search (condition, location, age, phase, status, distance, sort, "show me more", "only recruiting ones").
- "trial_qa": the user asks about specific trials already shown/selected/saved in this conversation, or names an NCT ID — eligibility, whether they qualify, locations, contacts, phase, design, comparing or ranking them, "this trial", "the second one", "the closest one", "which is best for me". Choose this over "trial_search" when the question is answerable from trials already found and does not ask for a new or changed search.
- "other": anything else (greetings, small talk, unrelated questions).`,
};
