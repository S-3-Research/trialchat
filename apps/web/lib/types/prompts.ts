/** Starter prompts shared by the landing/intake configuration and chat UI. */
export type ChatStarterPrompt = {
  label: string;
  prompt: string;
  icon?: string;
};

export type ExtendedStartScreenPrompt = ChatStarterPrompt & {
  short: string;
};

/** Chat shows the one-line `short` label; clicking still sends the full `prompt`. */
export const toChatStarterPrompts = (
  prompts: ExtendedStartScreenPrompt[]
): ChatStarterPrompt[] =>
  prompts.map(({ prompt, short, icon }) => ({
    label: short,
    prompt,
    icon,
  }));
