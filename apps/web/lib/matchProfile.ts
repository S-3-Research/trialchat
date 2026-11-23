/**
 * The personal profile (age / gender / ZIP) collected by the home-page
 * "Match me" modal and persisted in localStorage, so other search entry
 * points (e.g. the Trial Panel's start form) can pre-fill from it.
 */
export const MATCH_PROFILE_KEY = "match_profile_data";

export interface MatchProfile {
  age: string;
  gender: string;
  zipcode: string;
}

/** Reads the saved profile; returns undefined on the server, if absent, or if malformed. */
export function readMatchProfile(): MatchProfile | undefined {
  if (typeof window === "undefined") return undefined;
  try {
    const stored = localStorage.getItem(MATCH_PROFILE_KEY);
    return stored ? (JSON.parse(stored) as MatchProfile) : undefined;
  } catch {
    return undefined;
  }
}
