import type { Intent } from "../state.js";
import { FAST_MODEL } from "../lib/models.js";

/**
 * Follow-up prompts shown under each answer, generated after every branch
 * (knowledge / api_agent / trial_qa_agent / other_questions) and pushed as
 * a Generative UI message bound to that answer (see `nodes/suggestions.ts`).
 *
 * The prompt is `baseRules` (format, shared by every branch) + one
 * `profiles[intent]` (what kind of follow-ups make sense after that
 * branch), so e.g. a trial Q&A answer gets questions about those trials
 * rather than filter tweaks.
 */
export const suggestionsConfig = {
  model: process.env.SUGGESTIONS_MODEL ?? FAST_MODEL,
  temperature: 0.3,
  maxSuggestions: 3,
  baseRules: `Based on the conversation so far, write up to 3 short follow-up
messages the user could send next.

Each suggestion MUST be:
- Written in first person, as if the USER is typing it to the assistant
  (e.g. "Only show me recruiting trials", "How do these two trials
  differ?") — never third person, never a label or description of an
  action (NOT "Narrow to recruiting trials only", NOT "Filter: Phase 3").
- Concrete and ready to send as-is with no placeholders — the user should
  be able to tap it and send it unedited.
- Directly useful given what has already been discussed — never repeat
  something the user already asked or already has.
- In the same language the user is writing in.
- Within this assistant's focus, Alzheimer's disease and related
  dementias (ADRD), unless the user has brought up another condition.

Keep each suggestion under 10 words.`,
  profiles: {
    trial_search: `The assistant just ran or changed a trial search; results are in the
Trial Panel. The Panel's structured filters (condition, location/distance,
recruiting status, intervention type, phase, sex, age) are the primary way
users refine results. Suggest concrete filter refinements — narrowing when
there are many results, broadening (wider distance, all statuses, fewer
filters) when there are few or none. At most one suggestion may instead
ask about a specific top result by its short name. Never suggest sorting.`,
    trial_qa: `The assistant just answered a question about specific trial(s) the
user is looking at. Suggest natural next questions about THOSE trials:
comparing them, eligibility details, whether the user might qualify,
locations, what participation involves, what a term in the answer means,
or how to contact the study. Refer to trials by short name. Do not
suggest search filters or new searches.`,
    knowledge: `The assistant just answered a general question about clinical trials or
a condition. Suggest follow-ups that deepen understanding (a related
concept, a term used in the answer, what to expect, risks/benefits). If
the user seems to be looking for trials (see their stated goal, if
given), make at most one suggestion a concrete trial search request
(e.g. "Find Alzheimer's trials near me").`,
    other: `The user's last message was small talk or off-topic. Suggest ways to
get started with what this assistant does: finding clinical trials for
a condition, or learning how clinical trials work. Keep them concrete
(e.g. "Find Alzheimer's trials near me", "What happens in a clinical
trial?").`,
  } satisfies Record<Exclude<Intent, "panel_search">, string>,
  // Appended for fixed bookmark-scope conversations (always the trial_qa
  // profile), which have no Trial Panel filters or search.
  frozenScopeOverride: `This conversation discusses a fixed set of saved trials with NO search,
filters, or Trial Panel refinement. Never suggest filters, distance,
recruiting status, sorting, or finding more trials.`,
  roleTone: {
    clinician: "The user is a clinician: clinical terminology is fine.",
    user: "The user is a patient/individual: use plain, everyday words.",
    caregiver: "The user is a caregiver asking for someone else: use plain words; you may say \"my loved one\" instead of \"me\", but every suggestion must still name a concrete filter, trial, or topic.",
  } as Record<string, string>,
};
