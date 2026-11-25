import type { UserRole, ResponseStyle, UserIntent } from "@/lib/types/intake";

/** Single source for the intake questions — shared by the first-run modal and /settings so wording, order and defaults never drift. */
export type ChoiceOption<T extends string> = { value: T; label: string; description: string };
export type IntakeQuestion<T extends string> = { title: string; description: string; options: ChoiceOption<T>[]; defaultValue: T };

export const INTENT_QUESTION: IntakeQuestion<UserIntent> = {
  title: "What brings you here today?",
  description: "We'll suggest a starting point based on your goal.",
  defaultValue: "learn_about_alzheimer",
  options: [
    { value: "learn_about_alzheimer", label: "Learn about Alzheimer's disease", description: "I want to learn about Alzheimer's disease and ADRD" },
    { value: "trial_matching", label: "Find suitable clinical trials", description: "Help me search for and match with clinical trials" },
    { value: "learn_about_trials", label: "Learn about clinical trials", description: "I want to understand what clinical trials are" },
  ],
};

export const ROLE_QUESTION: IntakeQuestion<UserRole> = {
  title: "Who are you looking for information for?",
  description: "This helps us tailor our responses to your needs.",
  defaultValue: "user",
  options: [
    { value: "user", label: "Myself", description: "I'm looking for information for myself" },
    { value: "caregiver", label: "Someone else", description: "I'm helping someone else find information" },
    { value: "clinician", label: "As a clinician", description: "I'm a healthcare professional seeking clinical information" },
  ],
};

export const STYLE_QUESTION: IntakeQuestion<ResponseStyle> = {
  title: "Communication style",
  description: "How would you prefer to receive information?",
  defaultValue: "balanced",
  options: [
    { value: "concise", label: "Brief & direct", description: "Get straight to the point with essential information" },
    { value: "balanced", label: "Balanced", description: "A good mix of detail and clarity" },
    { value: "verbose", label: "Detailed & comprehensive", description: "In-depth explanations with context and examples" },
  ],
};
