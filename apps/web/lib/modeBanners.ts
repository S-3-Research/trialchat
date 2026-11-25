"use client";

import { useSyncExternalStore } from "react";

/**
 * Shared state for the site-wide mode banners (Test / Clinician). Each banner
 * shows expanded briefly on first load, then collapses into a badge in the
 * Header. The Header badge toggles the banner back open.
 */
export type ModeBannerId = "test" | "clinician";

type ModeBannerState = { active: boolean; expanded: boolean; pinned: boolean };
type State = Record<ModeBannerId, ModeBannerState>;

const INITIAL: State = {
  test: { active: false, expanded: false, pinned: false },
  clinician: { active: false, expanded: false, pinned: false },
};

let state: State = INITIAL;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function setModeBanner(id: ModeBannerId, patch: Partial<ModeBannerState>) {
  const prev = state[id];
  const next = { ...prev, ...patch };
  if (prev.active === next.active && prev.expanded === next.expanded && prev.pinned === next.pinned) return;
  state = { ...state, [id]: next };
  listeners.forEach((l) => l());
}

export function getModeBanner(id: ModeBannerId) {
  return state[id];
}

/** User-initiated toggle; pins the state so the auto-collapse timer won't override it. */
export function toggleModeBanner(id: ModeBannerId, expanded = !state[id].expanded) {
  setModeBanner(id, { expanded, pinned: true });
}

export function useModeBanners(): State {
  return useSyncExternalStore(subscribe, () => state, () => INITIAL);
}
