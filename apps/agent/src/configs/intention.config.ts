import { FAST_MODEL } from "../lib/models.js";

export const INTENTION_LABELS = ["knowledge", "trial_search", "trial_qa", "other"] as const;

/**
 * Classifies the user's latest message so `graph.ts` can route to the
 * matching specialist node (`knowledge`, `api_agent`, `trial_qa_agent`, or
 * `other_questions`).
 */
export const intentionConfig = {
  model: process.env.INTENTION_MODEL ?? FAST_MODEL,
  temperature: 0,
  labels: INTENTION_LABELS,
  stateKey: "intent" as const,
  systemPrompt: `Classify the user's latest message into exactly one category:
- "knowledge": general medical or clinical-research questions that are NOT about any specific trial already in this conversation — conditions, symptoms, treatments, drugs (including approvals, dosing, safety, or news about them), tests and procedures (e.g. "What is a PET scan?"), and how clinical trials work (e.g. "What does Phase 2 mean?"). Also any such question where the user asks to look something up or check the web for current information.
- "trial_search": the user wants to find, browse, or check for clinical trials matching their situation, or to start/change/refine/broaden/narrow a search (condition, location, age, phase, status, distance, sort, "show me more", "only recruiting ones").
- "trial_qa": the user asks about specific trials already shown/selected/saved in this conversation, or names an NCT ID — eligibility, whether they qualify, locations, contacts, phase, design, comparing or ranking them, "this trial", "the second one", "the closest one", "which is best for me". Choose this over "trial_search" when the question is answerable from trials already found and does not ask for a new or changed search.
- "other": only greetings, thanks, small talk, and questions clearly unrelated to health or clinical research (e.g. weather, sports). When a message is about health, medicine, or clinical research, never choose "other".`,
};
