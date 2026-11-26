import type { TrialBookmark, ThreadContextScope, TrialSnapshot } from "@acadia/shared-types";
import type { Trial } from "@/lib/types/trialSearch";
export type { TrialBookmark, ThreadContextScope, TrialSnapshot } from "@acadia/shared-types";

/** Trims a live search-result `Trial` down to the fields captured in a bookmark/scope snapshot. */
export function toTrialSnapshot(trial: Trial): TrialSnapshot | undefined {
  if (!trial.id) return undefined;
  const {
    id, title, recruitment_status, summary, eligibility_summary, conditions, phases, locations, min_age, max_age, links,
    official_links, intervention_types, sex, start_date, end_date, study_type, allow_healthy_volunteers,
  } = trial;
  return {
    id, title, recruitment_status, summary, eligibility_summary, conditions, phases, min_age, max_age, links,
    official_links, intervention_types, sex, start_date, end_date, study_type, allow_healthy_volunteers,
    locations: locations?.map(({ city, state, country, zipcode, facility_name, recruitment_status, map_link }) => ({
      city, state, country, zipcode, facility_name, recruitment_status, map_link,
    })),
  };
}

// One key per membership prevents unrelated cross-tab additions from overwriting
// each other. The guest identity is shared with normal conversation ownership.
const PREFIX = "trialchat:bookmark:";
export const BOOKMARK_EVENT = "trialchat:bookmarks-changed";
const keyFor = (userId: string, trialId: string) => `${PREFIX}${encodeURIComponent(userId)}:${encodeURIComponent(trialId)}`;
/** `crypto.randomUUID` only exists in secure contexts (HTTPS/localhost) — not e.g. a dev server opened over LAN on an iPad. */
function newBookmarkId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
export function readBookmarks(storage: Storage, userId: string): TrialBookmark[] {
  const prefix = `${PREFIX}${encodeURIComponent(userId)}:`;
  const result: TrialBookmark[] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (!key?.startsWith(prefix)) continue;
    const raw = storage.getItem(key);
    if (!raw) continue;
    const bookmark = JSON.parse(raw) as TrialBookmark;
    if (bookmark.userId === userId && typeof bookmark.trialId === "string") result.push(bookmark);
  }
  return result.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
/** `trial` captures the trial's data as it looked at bookmark time — the only copy any frozen conversation built from this bookmark will ever see. */
export function addTrialBookmark(storage: Storage, userId: string, trialId: string, trial?: TrialSnapshot, provenance: Pick<TrialBookmark, "sourceThreadId" | "sourceSearchId"> = {}) {
  const key = keyFor(userId, trialId);
  if (storage.getItem(key)) return;
  const bookmark: TrialBookmark = { id: newBookmarkId(), userId, trialId, createdAt: new Date().toISOString(), ...(trial ? { trial } : {}), ...provenance };
  storage.setItem(key, JSON.stringify(bookmark));
}
export function removeTrialBookmark(storage: Storage, userId: string, trialId: string) {
  storage.removeItem(keyFor(userId, trialId));
}
/** Re-saves a removed bookmark unchanged (same id/createdAt/snapshot) — used for "Undo". */
export function restoreTrialBookmark(storage: Storage, bookmark: TrialBookmark) {
  storage.setItem(keyFor(bookmark.userId, bookmark.trialId), JSON.stringify(bookmark));
}
/** `trials` should be the snapshot data (e.g. from the source `TrialBookmark`s) for each ID; entries missing a snapshot are simply omitted, not fetched. */
export function createTrialScope(type: "bookmark_full_snapshot" | "bookmark_picked_snapshot", trialIds: string[], trials: TrialSnapshot[] = []): Exclude<ThreadContextScope, { type: "trial_search" }> {
  const ids = [...new Set(trialIds)];
  if (!ids.length) throw new Error("Select at least one trial.");
  const idSet = new Set(ids);
  return { type, trialIds: ids, capturedAt: new Date().toISOString(), trials: trials.filter((t) => idSet.has(t.id)) };
}
