import { describe, expect, it } from "vitest";
import { AIMessage, HumanMessage, ToolMessage, type BaseMessage } from "@langchain/core/messages";
import { activeTrialSearchForModel, recentHistory } from "../src/lib/history.js";
import type { ActiveTrialSearchContext } from "../src/types/active-trial-search.js";

const turn = (n: number, withTool = false): BaseMessage[] => [
  new HumanMessage({ content: `q${n}`, id: `h${n}` }),
  ...(withTool
    ? [
        new AIMessage({ content: "", id: `c${n}`, tool_calls: [{ id: `t${n}`, name: "trial_search", args: {} }] }),
        new ToolMessage({ content: `big payload ${n}`, tool_call_id: `t${n}`, name: "trial_search", id: `r${n}` }),
      ]
    : []),
  new AIMessage({ content: `a${n}`, id: `a${n}` }),
];

describe("recentHistory", () => {
  it("keeps the last N user turns, starting at a user message", () => {
    const messages = [...turn(1), ...turn(2, true), ...turn(3)];
    const out = recentHistory(messages, 2);
    expect(out[0].id).toBe("h2");
    expect(out.map((m) => m.id)).toEqual(["h2", "c2", "r2", "a2", "h3", "a3"]);
  });

  it("stubs tool results from earlier turns but keeps the pairing", () => {
    const out = recentHistory([...turn(1, true), ...turn(2)], 5);
    const tool = out.find((m) => m.getType() === "tool") as ToolMessage;
    expect(tool.tool_call_id).toBe("t1");
    expect(tool.content).toMatch(/Earlier trial_search result omitted/);
    expect(out.find((m) => m.id === "c1")).toBeDefined();
  });

  it("keeps tool results from the current turn intact (also mid-turn, before the answer)", () => {
    const messages = [...turn(1), ...turn(2, true).slice(0, 3)];
    const out = recentHistory(messages, 1);
    expect(out.map((m) => m.id)).toEqual(["h2", "c2", "r2"]);
    expect(out[2].content).toBe("big payload 2");
  });

  it("returns everything when there is no user message", () => {
    const messages = [new AIMessage({ content: "hi" })];
    expect(recentHistory(messages, 2)).toBe(messages);
  });
});

describe("activeTrialSearchForModel", () => {
  const trial = {
    id: "NCT1",
    title: "AHEAD",
    recruitment_status: "recruiting",
    eligibility_summary: "long criteria",
    summary: "long summary",
    locations: [{ city: "Boston", map_link: "https://maps/x", facility_name: "MGH" }],
  };
  const search = {
    criteria: { conditions: ["Alzheimer's"] },
    pagination: { page: 1, pageSize: 10, total: 1, hasNextPage: false },
    status: "success",
    results: [trial],
  } as ActiveTrialSearchContext;

  it("full keeps every field", () => {
    expect(activeTrialSearchForModel(search, "full").results).toEqual([trial]);
  });

  it("brief keeps identity and headline facts only", () => {
    const [t] = activeTrialSearchForModel(search, "brief").results!;
    expect(t).toMatchObject({ id: "NCT1", title: "AHEAD", recruitment_status: "recruiting" });
    expect(t).not.toHaveProperty("eligibility_summary", "long criteria");
    expect(t.locations).toEqual([{ city: "Boston", state: undefined, country: undefined, distance_miles: undefined }]);
  });

  it("pinned trials replace results and stay detailed in brief mode, minus map links", () => {
    const out = activeTrialSearchForModel({ ...search, selectedTrials: [trial] }, "brief");
    expect(out.results).toBeUndefined();
    expect(out.selectedTrials![0].eligibility_summary).toBe("long criteria");
    expect(out.selectedTrials![0].locations![0]).not.toHaveProperty("map_link");
  });
});
