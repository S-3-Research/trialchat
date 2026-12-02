import { describe, expect, it } from "vitest";
import { isReasoningModel, modelParams, reasoningEffortFor, supportsTemperature } from "../src/lib/model-params.js";
import { AGENT_MODEL, FAST_MODEL, fastChatParams, fastResponsesReasoning } from "../src/lib/models.js";

describe("reasoningEffortFor", () => {
  it("maps minimal -> none on gpt-5.4+ and gpt-6.x models", () => {
    for (const m of ["gpt-5.6-terra", "gpt-5.4-mini", "gpt-6.1-terra", "gpt-6-luna"]) {
      expect(reasoningEffortFor(m, "minimal")).toBe("none");
    }
  });
  it("maps none -> minimal on the original gpt-5 family, including dated snapshots", () => {
    expect(reasoningEffortFor("gpt-5-mini", "none")).toBe("minimal");
    expect(reasoningEffortFor("gpt-5-mini-2025-08-07", "none")).toBe("minimal");
    expect(reasoningEffortFor("gpt-5", "none")).toBe("minimal");
  });
  it("leaves other efforts alone", () => {
    expect(reasoningEffortFor("gpt-6.1-terra", "low")).toBe("low");
    expect(reasoningEffortFor("gpt-5-mini", "minimal")).toBe("minimal");
  });
});

describe("model family checks", () => {
  it("treats gpt-5 and later (incl. gpt-6, gpt-10) as reasoning models that reject temperature", () => {
    for (const m of ["gpt-5-mini", "gpt-5.4-mini", "gpt-6-luna", "gpt-6.1-terra", "gpt-10"]) {
      expect(isReasoningModel(m)).toBe(true);
      expect(supportsTemperature(m)).toBe(false);
      expect(modelParams(m, 0.3)).toEqual({ model: m });
    }
  });
  it("keeps temperature for older chat models", () => {
    for (const m of ["gpt-4o-mini", "gpt-4.1"]) {
      expect(isReasoningModel(m)).toBe(false);
      expect(modelParams(m, 0.3)).toEqual({ model: m, temperature: 0.3 });
    }
  });
});

describe("fast tier", () => {
  it("defaults to gpt-6-luna and the answer tier to gpt-6.1-terra", () => {
    expect(FAST_MODEL).toBe("gpt-6-luna");
    expect(AGENT_MODEL).toBe("gpt-6.1-terra");
  });
  it("uses reasoning effort (no temperature) for reasoning models", () => {
    expect(fastChatParams("gpt-6-luna", 0)).toEqual({ model: "gpt-6-luna", reasoning: { effort: "none" } });
    expect(fastResponsesReasoning("gpt-6-luna")).toEqual({ effort: "none" });
  });
  it("uses temperature, and no reasoning, for non-reasoning models", () => {
    expect(fastChatParams("gpt-4o-mini", 0.3)).toEqual({ model: "gpt-4o-mini", temperature: 0.3 });
    expect(fastResponsesReasoning("gpt-4o-mini")).toBeUndefined();
  });
});
