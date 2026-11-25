import { describe, expect, it, vi } from "vitest";
import { routedMessage, withAgentRoute } from "@/lib/agentRoute";
import { criteriaToSearchArgs } from "@/components/assistant-ui/TrialSearchChatBridge";

vi.mock("@assistant-ui/react", () => ({ useAui: () => ({}), useAuiState: () => undefined }));
vi.mock("@assistant-ui/react-langgraph", () => ({ useLangGraphSetState: () => () => undefined }));

type Stream = Parameters<typeof withAgentRoute>[0];

describe("agent route hint", () => {
  it("keeps unrouted messages as plain text and routed ones on runConfig.custom", () => {
    expect(routedMessage("hi")).toBe("hi");
    expect(routedMessage("find trials", "panel_search", { search_args: { conditions: ["AD"] } })).toEqual({
      role: "user",
      content: [{ type: "text", text: "find trials" }],
      runConfig: { custom: { search_args: { conditions: ["AD"] }, route: "panel_search" } },
    });
  });
  it("maps runConfig.custom (route + extras) to configurable, pinned to the outgoing message id", async () => {
    const calls: [unknown, unknown][] = [];
    const inner = (async function* (messages: unknown, config: unknown) { calls.push([messages, config]); }) as unknown as Stream;
    const stream = withAgentRoute(inner);
    const drain = async (messages: object[], config: object) => { for await (const _ of await stream(messages as never, config as never)) void _; };
    const msg = { id: "m1", type: "human", content: "find" };
    await drain([msg], { runConfig: { custom: { route: "panel_search", search_args: { zipcode: "02115" } } } });
    expect(calls[0]).toEqual([[msg], { runConfig: { configurable: { route: "panel_search", search_args: { zipcode: "02115" }, route_message_id: "m1" } } }]);
    // A message without an id gets one, so the hint can still be pinned.
    await drain([{ type: "human", content: "find" }], { runConfig: { custom: { route: "trial_qa" } } });
    const [[sent], config] = calls[1] as [[{ id: string }], { runConfig: { configurable: { route_message_id: string } } }];
    expect(sent.id).toBeTruthy();
    expect(config.runConfig.configurable.route_message_id).toBe(sent.id);
    await drain([msg], { runConfig: {} });
    expect(calls[2]).toEqual([[msg], { runConfig: {} }]);
  });
  it("maps Panel criteria to trial_search tool args", () => {
    expect(criteriaToSearchArgs({ conditions: ["AD"], zipcode: "02115", recruitingStatus: "recruiting", city: undefined, otherFilters: { x: 1 } }))
      .toEqual({ conditions: ["AD"], zipcode: "02115", overall_status: "recruiting" });
    expect(criteriaToSearchArgs({ conditions: ["AD"], recruitingStatus: "all" })).toEqual({ conditions: ["AD"] });
  });
});

describe("match profile search args", () => {
  it("uses the default condition, numeric age, and only male/female as a sex filter", async () => {
    const { matchProfileToSearchArgs } = await import("@/lib/matchProfile");
    expect(matchProfileToSearchArgs({ age: "72", gender: "female", zipcode: "02115" }))
      .toEqual({ conditions: ["Alzheimer's disease"], age: 72, sex: "female", zipcode: "02115" });
    expect(matchProfileToSearchArgs({ age: "65.6", gender: "prefer_not_to_say", zipcode: "10001" }))
      .toEqual({ conditions: ["Alzheimer's disease"], age: 66, zipcode: "10001" });
  });
});
