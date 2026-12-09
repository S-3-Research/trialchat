/**
 * Per-tab state for an active user-testing session. sessionStorage survives reloads and
 * same-tab navigation but not new tabs, so only the tab that gave consent is recorded.
 */
export type UtSession = {
  id: string;
  uploadToken: string;
  participant: string;
  /** Epoch ms; every segment measures offsets from this so they share one timeline. */
  startedAt: number;
  /** Index for the next page load's segment. */
  nextSegment: number;
  paused: boolean;
  /** False after the participant continued without a microphone (or denied it). */
  audio: boolean;
  /** Chunks emitted per track across all segments; sent in the final manifest. */
  counts: Record<string, number>;
};

const KEY = "ut.session";
export const UT_SESSION_EVENT = "ut-session-change";

export function readUtSession(): UtSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as UtSession) : null;
  } catch {
    return null;
  }
}

export function writeUtSession(session: UtSession) {
  sessionStorage.setItem(KEY, JSON.stringify(session));
}

export function updateUtSession(patch: (s: UtSession) => UtSession): UtSession | null {
  const current = readUtSession();
  if (!current) return null;
  const next = patch(current);
  writeUtSession(next);
  return next;
}

export function clearUtSession() {
  sessionStorage.removeItem(KEY);
  window.dispatchEvent(new Event(UT_SESSION_EVENT));
}
