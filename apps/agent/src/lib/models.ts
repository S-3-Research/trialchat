import { isReasoningModel, reasoningEffortFor, supportsTemperature, type ReasoningEffort } from "./model-params.js";

/**
 * Two model tiers, each with one env var; existing per-node vars still
 * override (see .env.example):
 * - AGENT_MODEL: the answer-facing branches (knowledge, api_agent,
 *   trial_qa_agent, other_questions).
 * - FAST_MODEL: short, latency-critical helper calls (intent classifier,
 *   follow-up suggestions, web_search summary), run with
 *   FAST_REASONING_EFFORT — except web_search, which has its own effort
 *   (see web-search.tool.ts).
 */
export const AGENT_MODEL = process.env.AGENT_MODEL ?? "gpt-6.1-terra";
export const FAST_MODEL = process.env.FAST_MODEL ?? "gpt-6-luna";
export const FAST_REASONING_EFFORT = (process.env.FAST_REASONING_EFFORT ?? "none") as ReasoningEffort;

/** `ChatOpenAI` fields for a fast-tier call: low reasoning on reasoning models, temperature otherwise. */
export function fastChatParams(model: string, temperature: number) {
  return isReasoningModel(model)
    ? { model, reasoning: { effort: reasoningEffortFor(model, FAST_REASONING_EFFORT) } }
    : supportsTemperature(model)
      ? { model, temperature }
      : { model };
}

/** `reasoning` for a raw Responses API call on the fast tier (undefined for non-reasoning models). */
export function fastResponsesReasoning(model: string) {
  return isReasoningModel(model) ? { effort: reasoningEffortFor(model, FAST_REASONING_EFFORT) } : undefined;
}
