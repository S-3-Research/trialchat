import type { Trial, TrialLocation } from "@/lib/types/trialSearch";
import { formatPlace, toTitleCase } from "@/lib/trialDisplay";

/**
 * "Contact trial site" requests: the user opts in to be contacted by a
 * trial's study team. Requests are stored in Supabase for the ops team to
 * follow up (see app/api/contact-requests); this module holds the shared
 * types plus the two pieces kept in the browser — which trials were
 * already contacted, and (if the user agreed) their contact details for
 * pre-filling the next request.
 */

export type PreferredContact = "email" | "phone";
export type ContactRelationship = "self" | "caregiver";

/** Bump whenever CONSENT_TEXT changes; every request stores the version it was sent under. */
export const CONSENT_VERSION = "2026-12-04";

export function consentText(trialId: string): string {
  return `By sending, you agree that TrialChat may share the information above with the study team for ${trialId}, who may contact you by email or phone about this trial. This does not enroll you in the trial, and you can ask them to stop contacting you at any time.`;
}

export type ContactSite = Pick<TrialLocation, "facility_name" | "city" | "state" | "zipcode" | "country">;

export type ContactProfile = {
  name: string;
  email: string;
  phone: string;
  preferred: PreferredContact;
  relationship?: ContactRelationship;
};

export type ContactRequestPayload = ContactProfile & {
  trial_id: string;
  trial_title?: string;
  site?: ContactSite;
  age?: number;
  zipcode?: string;
  consent_version: string;
  consent_text: string;
  guest_user_id?: string;
  is_test?: boolean;
  source_thread_id?: string;
  source_search_id?: string;
};

/** What this browser remembers about a sent request (the full record lives in Supabase). */
export type ContactedTrial = {
  trialId: string;
  sentAt: string;
  site?: ContactSite;
};

export const CONTACT_EVENT = "trialchat:contact-requests-changed";
const CONTACTED_PREFIX = "trialchat:contacted:";
const PROFILE_KEY = "trialchat:contact_profile";

const contactedKey = (userId: string, trialId: string) => `${CONTACTED_PREFIX}${encodeURIComponent(userId)}:${encodeURIComponent(trialId)}`;

export function readContactedTrials(storage: Storage, userId: string): ContactedTrial[] {
  const prefix = `${CONTACTED_PREFIX}${encodeURIComponent(userId)}:`;
  const result: ContactedTrial[] = [];
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (!key?.startsWith(prefix)) continue;
    try {
      const entry = JSON.parse(storage.getItem(key) ?? "") as ContactedTrial;
      if (typeof entry.trialId === "string") result.push(entry);
    } catch {
      // Ignore a corrupted entry rather than hiding every other one.
    }
  }
  return result;
}

export function markTrialContacted(storage: Storage, userId: string, entry: ContactedTrial) {
  storage.setItem(contactedKey(userId, entry.trialId), JSON.stringify(entry));
}

export function readContactProfile(storage: Storage): ContactProfile | undefined {
  try {
    const raw = storage.getItem(PROFILE_KEY);
    const profile = raw ? (JSON.parse(raw) as ContactProfile) : undefined;
    return profile?.name ? profile : undefined;
  } catch {
    return undefined;
  }
}

export function saveContactProfile(storage: Storage, profile: ContactProfile) {
  storage.setItem(PROFILE_KEY, JSON.stringify(profile));
}

export function clearContactProfile(storage: Storage) {
  storage.removeItem(PROFILE_KEY);
}

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
/** Loose on purpose: international formats vary; 7–15 digits covers E.164. */
export function isValidPhone(phone: string): boolean {
  const digits = phone.replace(/\D/g, "");
  return digits.length >= 7 && digits.length <= 15 && /^[\d\s()+.-]+$/.test(phone.trim());
}

export function formatSite(site: ContactSite | undefined): string | undefined {
  if (!site) return undefined;
  // Source data is often all lower-case; display it the way the trial cards do.
  const facility = site.facility_name ? toTitleCase(site.facility_name) : undefined;
  return [facility, formatPlace(site)].filter(Boolean).join(" · ") || undefined;
}

/** The sites a request can go to (nearest first, as in the search results), de-duplicated by facility + city. */
export function contactSites(trial: Trial): ContactSite[] {
  const seen = new Set<string>();
  const sites: ContactSite[] = [];
  for (const l of trial.locations ?? []) {
    const site: ContactSite = { facility_name: l.facility_name, city: l.city, state: l.state, zipcode: l.zipcode, country: l.country };
    const key = `${site.facility_name ?? ""}|${site.city ?? ""}|${site.state ?? ""}`;
    if (seen.has(key) || !formatSite(site)) continue;
    seen.add(key);
    sites.push(site);
  }
  return sites;
}
