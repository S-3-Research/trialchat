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

/** Same default condition as the Trial Panel's start form. */
export const MATCH_DEFAULT_CONDITIONS = ["Alzheimer's disease"];

/**
 * Profile → `trial_search` args for the agent's LLM-free "panel_search"
 * route (see lib/agentRoute.ts). Only male/female map to a `sex` filter;
 * other gender answers leave it unset (all).
 */
export function matchProfileToSearchArgs(profile: MatchProfile): Record<string, unknown> {
  const age = Math.round(Number(profile.age));
  return {
    conditions: MATCH_DEFAULT_CONDITIONS,
    ...(Number.isFinite(age) ? { age } : {}),
    ...(profile.gender === "male" || profile.gender === "female" ? { sex: profile.gender } : {}),
    zipcode: profile.zipcode,
  };
}
