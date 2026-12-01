import { afterEach, describe, expect, it, vi } from "vitest";

vi.hoisted(() => {
  process.env.PANEL_SEARCH_MIN_THINKING_MS = "0";
  process.env.PANEL_SEARCH_MIN_SEARCHING_MS = "0";
});
import { AIMessage, HumanMessage, ToolMessage } from "@langchain/core/messages";
import { panelSearchCallNode, panelSearchRunNode } from "../src/nodes/panel-search.js";
import type { AgentStateType } from "../src/state.js";

afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("panel_search (LLM-free) nodes", () => {
  it("emits a trial_search tool call, then the full result as artifact plus a templated reply", async () => {
    vi.stubEnv("CLINICAL_TRIALS_API_KEY", "test");
    const fetcher = vi.fn(async () => new Response(JSON.stringify({
      matched_trial: [{ clinical_trial: { id: "NCT1", title: "Trial one" }, matched_locations: [] }],
      summary_report: "We found total 12 matched trial in our database, total 2 pages.",
    })));
    vi.stubGlobal("fetch", fetcher);
    const config = { configurable: { route: "panel_search", search_args: { conditions: ["Alzheimer's disease"], zipcode: "02115", overall_status: "recruiting" } } };

    const { messages: [call] } = await panelSearchCallNode({} as AgentStateType, config);
    const toolCall = (call as AIMessage).tool_calls![0];
    expect(toolCall).toMatchObject({ name: "trial_search", args: { conditions: ["Alzheimer's disease"], zipcode: "02115", overall_status: "recruiting", item_per_page: 10, page: 1 } });

    const state = { messages: [new HumanMessage("Find trials"), call] } as unknown as AgentStateType;
    const { messages: [tool, reply] } = await panelSearchRunNode(state);
    const [, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toMatchObject({ zipcode: "02115", item_per_page: 10 });
    expect(tool).toBeInstanceOf(ToolMessage);
    expect((tool as ToolMessage).tool_call_id).toBe(toolCall.id);
    expect((tool as ToolMessage).artifact).toMatchObject({ success: true, total: 12, trials: [{ id: "NCT1" }] });
    expect(reply.content).toBe("I found 12 trials matching Alzheimer's disease · near 02115 · recruiting — see the Trial Panel to review them.");
  });
});
