"use client";

import { useState } from "react";
import { Check, Send } from "lucide-react";
import { useContactRequests } from "@/hooks/useContactRequests";
import type { Trial } from "@/lib/types/trialSearch";
import { ContactSiteModal } from "./ContactSiteModal";
import { CONTACTED_PILL, CONTACT_CTA } from "./contactStyles";

/** Statuses where the study team is no longer taking new participants. */
const CLOSED_STATUSES = new Set(["completed", "terminated", "withdrawn", "suspended", "active_not_recruiting"]);

export function canContactTrial(trial: Trial): boolean {
  return !!trial.id && !CLOSED_STATUSES.has(trial.recruitment_status?.toLowerCase() ?? "");
}

/**
 * The primary "Contact trial site" CTA. Its label shortens with the
 * surrounding `@container`'s width rather than truncating:
 * - `card`: "Contact site" → icon only (very narrow cards).
 * - `details`: "Contact trial site" → "Contact site".
 * Once a request was sent it turns into a quiet "Requested" pill that
 * reopens the request's status.
 */
export function ContactSiteButton({ trial, variant, sourceThreadId, sourceSearchId }: {
  trial: Trial;
  variant: "card" | "details";
  sourceThreadId?: string;
  sourceSearchId?: string;
}) {
  const [open, setOpen] = useState(false);
  const { contactedTrial } = useContactRequests();
  if (!canContactTrial(trial)) return null;
  const contacted = contactedTrial(trial.id);
  const size = variant === "card"
    ? "h-8 [@media(hover:none)]:h-10 px-2.5 @xs:px-3 text-[0.8125rem]"
    : "h-10 px-5 text-sm";
  const icon = variant === "card" ? "h-3.5 w-3.5" : "h-4 w-4";

  const button = (
      <button
        type="button"
        aria-haspopup="dialog"
        aria-label={contacted ? `Contact requested for ${trial.id}` : `Contact the trial site for ${trial.id}`}
        title={contacted ? "Contact requested" : "Contact trial site"}
        className={`${contacted ? CONTACTED_PILL : CONTACT_CTA} ${size} shrink-0 whitespace-nowrap`}
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
      >
        {contacted ? <Check aria-hidden className={icon} strokeWidth={2.5} /> : <Send aria-hidden className={icon} strokeWidth={2} />}
        {variant === "card" ? (
          contacted ? (
            <span className="hidden @xs:inline">Requested</span>
          ) : (
            <span className="hidden @xs:inline">
              Contact site
            </span>
          )
        ) : contacted ? (
          <span>Contact requested</span>
        ) : (
          <span>
            Contact<span className="hidden @sm:inline"> trial</span> site
          </span>
        )}
      </button>
  );
  const modal = open && (
        <ContactSiteModal
          trial={trial}
          contacted={contacted}
          sourceThreadId={sourceThreadId}
          sourceSearchId={sourceSearchId}
          onClose={() => setOpen(false)}
        />
  );

  if (variant === "card") return <>{button}{modal}</>;
  return (
    <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2">
      {button}
      <p className="min-w-[12rem] flex-1 text-[0.8125rem] leading-snug text-slate-500 dark:text-slate-400">
        {contacted
          ? "You asked the study team to contact you. They may reach out by email or phone."
          : "Share your contact info and the study team can reach out. It doesn't enroll you."}
      </p>
      {modal}
    </div>
  );
}
