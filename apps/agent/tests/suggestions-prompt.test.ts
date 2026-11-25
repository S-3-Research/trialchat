import { describe, expect, it } from "vitest";
import { buildSystemPrompt } from "../src/nodes/suggestions.js";
import { suggestionsConfig } from "../src/configs/suggestions.config.js";
import type { AgentStateType } from "../src/state.js";

type S = Parameters<typeof buildSystemPrompt>[1];
const search = { criteria: { conditions: ["Alzheimer's"], recruitingStatus: "recruiting" }, results: [], status: "success", pagination: { page: 1, pageSize: 10, total: 5, hasNextPage: false }, selectedTrials: [{ id: "NCT1", title: "AHEAD" }] } as unknown as AgentStateType["activeTrialSearch"];
const prompt = (state: Partial<S>) => buildSystemPrompt([], state as S);

describe("suggestions prompt per branch", () => {
  it("uses the filter profile plus applied filters only after a trial search", () => {
    const p = prompt({ intent: "trial_search", activeTrialSearch: search });
    expect(p).toContain(suggestionsConfig.profiles.trial_search);
    expect(p).toMatch(/Filters currently applied.*recruiting/);
  });
  it("uses trial-focused questions with the pinned titles for trial_qa, without filters", () => {
    const p = prompt({ intent: "trial_qa", activeTrialSearch: search });
    expect(p).toContain(suggestionsConfig.profiles.trial_qa);
    expect(p).toContain('"AHEAD"');
    expect(p).not.toContain("Filters currently applied");
  });
  it("adds the stated goal for knowledge and role tone everywhere", () => {
    const p = prompt({ intent: "knowledge", userContext: { role: "clinician", intent: "trial_matching" } });
    expect(p).toContain(suggestionsConfig.profiles.knowledge);
    expect(p).toContain("stated goal: trial_matching");
    expect(p).toContain(suggestionsConfig.roleTone.clinician);
  });
  it("forces the trial_qa profile plus the fixed-scope override in bookmark chats", () => {
    const p = prompt({ intent: "trial_search", contextScope: { type: "bookmark_picked_snapshot", trialIds: ["NCT1"], capturedAt: "2026-01-01T00:00:00Z", trials: [{ id: "NCT1", title: "AHEAD" }] } });
    expect(p).toContain(suggestionsConfig.profiles.trial_qa);
    expect(p).toContain(suggestionsConfig.frozenScopeOverride);
    expect(p).not.toContain(suggestionsConfig.profiles.trial_search);
  });
  it("falls back to the getting-started profile with no intent", () => {
    expect(prompt({})).toContain(suggestionsConfig.profiles.other);
  });
});
