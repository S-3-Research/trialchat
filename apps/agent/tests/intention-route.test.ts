import { describe, expect, it, vi } from "vitest";
import { HumanMessage } from "@langchain/core/messages";

vi.mock("../src/factories/create-classifier-node.js", () => ({
  createClassifierNode: () => async () => ({ intent: "classified" }),
}));
import { intentionNode } from "../src/nodes/intention.js";
import type { AgentStateType } from "../src/state.js";

const MSG_ID = "msg-1";
const state = (extra: Partial<AgentStateType> = {}) =>
  ({ messages: [new HumanMessage({ id: MSG_ID, content: "hi" })], ...extra }) as unknown as AgentStateType;
const withRoute = (route: unknown, extra: Record<string, unknown> = {}) => ({ configurable: { route, route_message_id: MSG_ID, ...extra } });
const frozen = { type: "bookmark_picked_snapshot", trialIds: ["NCT00000001"], capturedAt: "2026-01-01T00:00:00Z", trials: [] } as const;

describe("intention route hint", () => {
  it("uses an allowlisted per-run route without calling the classifier", async () => {
    expect(await intentionNode(state(), withRoute("trial_search"))).toEqual({ intent: "trial_search" });
    expect(await intentionNode(state(), withRoute("trial_qa"))).toEqual({ intent: "trial_qa" });
  });
  it("routes the Panel form to the LLM-free panel_search only with valid structured args", async () => {
    const cfg = (search_args: unknown) => withRoute("panel_search", { search_args });
    expect(await intentionNode(state(), cfg({ conditions: ["Alzheimer's disease"], zipcode: "02115" }))).toEqual({ intent: "panel_search" });
    // Invalid or condition-less args fall back to the LLM search branch.
    expect(await intentionNode(state(), cfg({ conditions: ["AD"], age: "old" }))).toEqual({ intent: "trial_search" });
    expect(await intentionNode(state(), cfg({ zipcode: "02115" }))).toEqual({ intent: "trial_search" });
  });
  it("ignores a hint inherited from an earlier run (LangGraph merges thread configurable into later runs)", async () => {
    const later = { messages: [new HumanMessage({ id: MSG_ID, content: "find" }), new HumanMessage({ id: "msg-2", content: "hello" })] } as unknown as AgentStateType;
    expect(await intentionNode(later, withRoute("trial_qa"))).toEqual({ intent: "classified" });
    // A hint without the message it belongs to is ignored too.
    expect(await intentionNode(state(), { configurable: { route: "trial_qa" } })).toEqual({ intent: "classified" });
  });
  it("never lets a hint override a fixed bookmark scope", async () => {
    expect(await intentionNode(state({ contextScope: frozen } as Partial<AgentStateType>), withRoute("trial_search"))).toEqual({ intent: "trial_qa" });
  });
});
