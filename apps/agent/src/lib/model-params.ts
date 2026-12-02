/**
 * The GPT-5 generation and later (gpt-5*, gpt-6*, ...) only support the
 * default `temperature` (1) — passing any other value causes OpenAI to reject
 * the request with "Unsupported value: 'temperature' does not support 0.3
 * with this model." Centralize the "should we even send temperature" check
 * here so every `new ChatOpenAI({...})` call site stays a one-liner and
 * doesn't need to special-case model families itself.
 */
const GPT5_OR_LATER = /^gpt-([5-9]|\d{2,})(?!\d)/i;

export function supportsTemperature(model: string): boolean {
  return !GPT5_OR_LATER.test(model);
}

/** Models that take `reasoning.effort` (gpt-5 and later, o-series). */
export function isReasoningModel(model: string): boolean {
  return GPT5_OR_LATER.test(model) || /^o\d/i.test(model);
}

/**
 * Builds the `{ model, temperature? }` fields to spread into a
 * `ChatOpenAI`/`withStructuredOutput` constructor, omitting `temperature`
 * entirely for model families that reject a custom value.
 */
export function modelParams(model: string, temperature: number) {
  return supportsTemperature(model) ? { model, temperature } : { model };
}

export type ReasoningEffort = "none" | "minimal" | "low" | "medium" | "high";

/**
 * The original gpt-5 family (gpt-5, gpt-5-mini, gpt-5-nano and their dated
 * snapshots) has "minimal" but no "none"; later gpt-5.x models have "none"
 * but reject "minimal" with a 400. Map between the two so a config's
 * lowest-effort setting works whichever model an env var picks.
 */
export function reasoningEffortFor(model: string, effort: ReasoningEffort): ReasoningEffort {
  const original = /^gpt-5(-(mini|nano))?(-\d{4}-\d{2}-\d{2})?$/i.test(model);
  if (original && effort === "none") return "minimal";
  if (!original && effort === "minimal") return "none";
  return effort;
}
