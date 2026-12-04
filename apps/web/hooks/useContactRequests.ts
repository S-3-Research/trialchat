"use client";
import { useCallback, useEffect, useState } from "react";
import { getOrCreateGuestUserId, isTestMode } from "@/lib/guestId";
import {
  CONTACT_EVENT, clearContactProfile, markTrialContacted, readContactProfile, readContactedTrials, saveContactProfile,
  type ContactProfile, type ContactRequestPayload, type ContactedTrial,
} from "@/lib/contactRequests";

/** Contacted-trial status and the remembered contact details, kept in sync across components and tabs. */
export function useContactRequests() {
  const [contacted, setContacted] = useState<ContactedTrial[]>([]);
  const [profile, setProfile] = useState<ContactProfile>();
  const refresh = useCallback(() => {
    try {
      setContacted(readContactedTrials(localStorage, getOrCreateGuestUserId()));
      setProfile(readContactProfile(localStorage));
    } catch {
      // Storage unavailable (e.g. blocked): the button just never shows a contacted state.
    }
  }, []);
  useEffect(() => {
    refresh();
    window.addEventListener("storage", refresh);
    window.addEventListener(CONTACT_EVENT, refresh);
    return () => {
      window.removeEventListener("storage", refresh);
      window.removeEventListener(CONTACT_EVENT, refresh);
    };
  }, [refresh]);

  /** Sends the request; throws with a user-facing message on failure. */
  const submit = async (payload: Omit<ContactRequestPayload, "guest_user_id" | "is_test">, remember: boolean) => {
    const userId = getOrCreateGuestUserId();
    const res = await fetch("/api/contact-requests", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...payload, guest_user_id: userId, is_test: isTestMode() }),
    });
    if (!res.ok) throw new Error("We couldn't send your request. Please try again.");
    try {
      markTrialContacted(localStorage, userId, { trialId: payload.trial_id, sentAt: new Date().toISOString(), site: payload.site });
      const { name, email, phone, preferred, relationship } = payload;
      if (remember) saveContactProfile(localStorage, { name, email, phone, preferred, relationship });
      else clearContactProfile(localStorage);
    } catch {
      // The request itself was sent; only the local status couldn't be saved.
    }
    window.dispatchEvent(new Event(CONTACT_EVENT));
  };

  const forgetProfile = () => {
    try { clearContactProfile(localStorage); } catch { /* nothing stored */ }
    window.dispatchEvent(new Event(CONTACT_EVENT));
  };

  return {
    profile,
    submit,
    forgetProfile,
    contactedTrial: (trialId: string | undefined) => (trialId ? contacted.find((c) => c.trialId === trialId) : undefined),
  };
}
