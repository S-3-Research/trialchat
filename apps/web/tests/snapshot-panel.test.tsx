import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { AnchorHTMLAttributes } from "react";
import { act, create, type ReactTestRenderer } from "react-test-renderer";
import { BookmarkSnapshotPanel, type TrialSnapshot } from "@/components/bookmarks/BookmarkSnapshotPanel";
import { ThreadScopeHeader } from "@/components/bookmarks/ThreadScope";

const live = vi.hoisted(() => ({ bookmarks: [{ trialId: "NCT00000001", trial: { id: "NCT00000001", title: "Trial title", eligibility_summary: "Eligibility details" } }], ready: true }));
const createThread = vi.hoisted(() => vi.fn());
vi.mock("@/hooks/useBookmarks", () => ({ useBookmarks: () => live }));
vi.mock("@/lib/createScopedThread", () => ({ createScopedThread: createThread }));
vi.mock("next/link", () => ({ default: (props: AnchorHTMLAttributes<HTMLAnchorElement>) => <a {...props} /> }));
const append = vi.hoisted(() => vi.fn());
vi.mock("@assistant-ui/react", () => ({ useAui: () => ({ thread: { append } }), useAuiState: () => false }));
const scope: TrialSnapshot = { type: "bookmark_full_snapshot", trialIds: ["NCT00000001", "NCT00000002"], capturedAt: "2026-09-21T00:00:00Z", trials: [{ id: "NCT00000001", title: "Trial title", eligibility_summary: "Eligibility details" }] };
let root: ReactTestRenderer;
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
afterEach(async () => { if (root) await act(async () => root.unmount()); vi.restoreAllMocks(); vi.unstubAllGlobals(); });
const text = () => JSON.stringify(root.toJSON());
describe("snapshot panel", () => {
  it("retains all members and opens the shared details sheet without mutation controls, never fetching live", async () => {
    vi.stubGlobal("window", { addEventListener: vi.fn(), removeEventListener: vi.fn() });
    const fetcher = vi.spyOn(globalThis, "fetch");
    const original = JSON.stringify(scope);
    const toggle = vi.fn();
    await act(async () => { root = create(<BookmarkSnapshotPanel scope={scope} onClose={() => undefined} onToggleFullscreen={toggle} />); });
    expect(text()).toContain("2 bookmarked trials");
    expect(text()).toContain("These are the trials included when this conversation started.");
    expect(text()).not.toMatch(/Remove bookmark|Edit filters|Load more|Add new bookmarks|Bookmark/);
    const fullscreen = root.root.findAllByType("button").find((b) => b.props["aria-label"] === "Fullscreen")!;
    expect(fullscreen.props.disabled).toBeFalsy();
    await act(async () => { fullscreen.props.onClick(); });
    expect(toggle).toHaveBeenCalled();
    const cards = root.root.findAll((node) => node.type === "div" && node.props.tabIndex === 0);
    expect(cards).toHaveLength(2);
    await act(async () => { cards[0].props.onClick(); });
    const sheet = root.root.find((node) => node.props.role === "dialog");
    expect(sheet.props.inert).toBe(false);
    expect(text()).toContain("Back to trials");
    expect(text()).toContain("Eligibility details");
    expect(JSON.stringify(scope)).toBe(original);
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("sends Ask presets to the scoped chat", async () => {
    const onAsk = vi.fn();
    await act(async () => { root = create(<BookmarkSnapshotPanel scope={scope} onAsk={onAsk} />); });
    const askButtons = root.root.findAllByType("button").filter((b) => b.props["aria-label"] === "Ask TrialChat about this trial");
    expect(askButtons).toHaveLength(2);
    expect(text()).not.toContain("Ask my own question");
  });
  it("keeps unavailable trials in the fixed collection when no snapshot was saved for them", async () => {
    await act(async () => { root = create(<BookmarkSnapshotPanel scope={scope} onClose={() => undefined} />); });
    expect(text()).toContain("Trial title");
    expect(text()).toContain("NCT00000002");
    expect(text()).toContain("No saved details for this trial.");
  });
});
describe("collection change notice", () => {
  it("creates a different conversation carrying the current snapshots, never changes the current snapshot", async () => {
    const assign = vi.fn();
    vi.stubGlobal("window", { location: { assign } });
    createThread.mockResolvedValue("new-thread");
    await act(async () => { root = create(<ThreadScopeHeader scope={scope} onViewTrials={() => undefined} />); });
    expect(text()).toContain("Your bookmarks have changed");
    const start = root.root.findAllByType("button").find((b) => b.children.join("").includes("Start a new chat"))!;
    await act(async () => { await start.props.onClick(); });
    expect(createThread).toHaveBeenCalledWith("bookmark_full_snapshot", ["NCT00000001"], "Discuss 1 bookmarked trial", [live.bookmarks[0].trial]);
    expect(assign).toHaveBeenCalledWith("/chat?thread=new-thread");
    expect(scope.trialIds).toHaveLength(2);
  });
  it("does not mislabel a deliberate selection as a changed collection", async () => {
    await act(async () => { root = create(<ThreadScopeHeader scope={{ ...scope, type: "bookmark_picked_snapshot" }} onViewTrials={() => undefined} />); });
    expect(text()).not.toContain("Your bookmarks have changed");
    expect(text()).toContain("Search for more trials");
  });
});

