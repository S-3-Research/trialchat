import type { ChatStarterPrompt } from "@/lib/types/prompts";

/** "Try asking" suggestions for a conversation scoped to a fixed set of bookmarked trials. */
export function getScopedPrompts(count: number): ChatStarterPrompt[] {
  if (count <= 1) {
    return [
      { label: "Summarize this trial", prompt: "Give me a plain-language summary of this trial.", icon: "notebook" },
      { label: "Explain who can join", prompt: "Explain this trial's eligibility criteria in plain language.", icon: "clipboard-check" },
      { label: "Where are the study sites?", prompt: "Where are this trial's study sites located?", icon: "map" },
      { label: "What would taking part involve?", prompt: "What would taking part in this trial involve, such as visits, procedures, and how long it lasts?", icon: "circle-question" },
    ];
  }
  return [
    { label: "Compare these trials side by side", prompt: `Compare these ${count} trials side by side: phase, recruitment status, key eligibility criteria, and locations.`, icon: "scale" },
    { label: "How do their eligibility criteria differ?", prompt: `How do the eligibility criteria of these ${count} trials differ?`, icon: "clipboard-check" },
    { label: "Which are recruiting, and where?", prompt: "Which of these trials are currently recruiting, and where are their study sites?", icon: "map" },
    { label: "Which might be a good fit for me?", prompt: "Which of these trials might be a good fit for me, and why? Ask me anything you need to know.", icon: "sparkles" },
  ];
}
