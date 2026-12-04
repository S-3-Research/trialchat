"use client";

import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { CircleCheck, Pencil, Send, ShieldCheck, X as XIcon } from "lucide-react";
import { fieldCls } from "@/components/page/Page";
import { useContactRequests } from "@/hooks/useContactRequests";
import { useBookmarks } from "@/hooks/useBookmarks";
import { toTrialSnapshot } from "@/lib/bookmarks";
import { readMatchProfile } from "@/lib/matchProfile";
import { INTAKE_STORAGE_KEY, type IntakeData } from "@/lib/types/intake";
import type { Trial } from "@/lib/types/trialSearch";
import {
  CONSENT_VERSION, EMAIL_RE, consentText, contactSites, formatSite, isValidPhone, readContactProfile,
  type ContactRelationship, type ContactedTrial, type PreferredContact,
} from "@/lib/contactRequests";
import { CONTACT_CTA } from "./contactStyles";

type View = "form" | "confirm" | "sent" | "success";
type Errors = Partial<Record<"name" | "email" | "phone" | "contact" | "submit", string>>;

const PREFERRED_OPTIONS: { value: PreferredContact; label: string }[] = [
  { value: "email", label: "Email" },
  { value: "phone", label: "Phone call" },
];
const RELATIONSHIP_OPTIONS: { value: ContactRelationship; label: string }[] = [
  { value: "self", label: "Myself" },
  { value: "caregiver", label: "Someone I care for" },
];

function intakeRelationship(): ContactRelationship | undefined {
  try {
    const role = (JSON.parse(localStorage.getItem(INTAKE_STORAGE_KEY) ?? "null") as IntakeData | null)?.role;
    return role === "caregiver" ? "caregiver" : role === "user" ? "self" : undefined;
  } catch {
    return undefined;
  }
}

function formatSentAt(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

/**
 * Opt-in form for being contacted by a trial's study team. Rendered in a
 * portal (trial cards are transformed on hover, which would otherwise trap
 * a `fixed` overlay inside the card), with clicks and keys stopped from
 * reaching the card / details sheet underneath.
 */
export function ContactSiteModal({ trial, contacted, sourceThreadId, sourceSearchId, onClose }: {
  trial: Trial;
  /** This trial's earlier request, if any (from the opening button's already-loaded state). */
  contacted?: ContactedTrial;
  sourceThreadId?: string;
  sourceSearchId?: string;
  onClose: () => void;
}) {
  const trialId = trial.id!;
  const { submit } = useContactRequests();
  // Read synchronously (the modal only mounts on click) so the first render is already pre-filled.
  const [profile] = useState(() => readContactProfile(localStorage));
  const { isTrialBookmarked, setBookmarked } = useBookmarks();
  const sites = useMemo(() => contactSites(trial), [trial]);
  const match = useMemo(() => readMatchProfile(), []);
  const titleId = useId();

  const [view, setView] = useState<View>(() => (contacted ? "sent" : profile ? "confirm" : "form"));
  const [name, setName] = useState(profile?.name ?? "");
  const [email, setEmail] = useState(profile?.email ?? "");
  const [phone, setPhone] = useState(profile?.phone ?? "");
  const [preferred, setPreferred] = useState<PreferredContact>(profile?.preferred ?? "email");
  const [relationship, setRelationship] = useState<ContactRelationship | undefined>(() => (profile ? profile.relationship : intakeRelationship()));
  const [siteIndex, setSiteIndex] = useState(0);
  const [shareAge, setShareAge] = useState(true);
  const [shareZip, setShareZip] = useState(true);
  const [remember, setRemember] = useState(true);
  const [errors, setErrors] = useState<Errors>({});
  const [sending, setSending] = useState(false);
  const firstFieldRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (view === "form") firstFieldRef.current?.focus();
    else dialogRef.current?.focus();
  }, [view]);

  const validate = (): boolean => {
    const next: Errors = {};
    if (!name.trim()) next.name = "Please enter your name";
    if (!email.trim() && !phone.trim()) next.contact = "Add an email or phone number so the study team can reach you";
    if (email.trim() && !EMAIL_RE.test(email.trim())) next.email = "Please enter a valid email";
    if (phone.trim() && !isValidPhone(phone)) next.phone = "Please enter a valid phone number";
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  // Only offer the preferred method the user actually gave details for.
  const hasEmail = !!email.trim();
  const hasPhone = !!phone.trim();
  const effectivePreferred: PreferredContact = preferred === "phone" ? (hasPhone || !hasEmail ? "phone" : "email") : hasEmail || !hasPhone ? "email" : "phone";

  const send = async () => {
    if (!validate()) {
      setView("form");
      return;
    }
    setSending(true);
    setErrors({});
    const age = shareAge && match?.age ? Math.round(Number(match.age)) : undefined;
    try {
      await submit(
        {
          name: name.trim(),
          email: email.trim(),
          phone: phone.trim(),
          preferred: effectivePreferred,
          relationship,
          trial_id: trialId,
          trial_title: trial.title,
          site: sites[siteIndex],
          age: Number.isFinite(age) ? age : undefined,
          zipcode: shareZip ? match?.zipcode : undefined,
          consent_version: CONSENT_VERSION,
          consent_text: consentText(trialId),
          source_thread_id: sourceThreadId,
          source_search_id: sourceSearchId,
        },
        remember,
      );
      // A trial worth contacting is worth keeping.
      if (!isTrialBookmarked(trialId)) setBookmarked(trialId, true, toTrialSnapshot(trial), { sourceThreadId, sourceSearchId });
      setView("success");
    } catch (e) {
      setErrors({ submit: e instanceof Error ? e.message : "We couldn't send your request. Please try again." });
    } finally {
      setSending(false);
    }
  };

  const shareChips = [
    match?.age ? { key: "age", label: `Age ${match.age}`, on: shareAge, toggle: () => setShareAge((v) => !v) } : undefined,
    match?.zipcode ? { key: "zip", label: `ZIP ${match.zipcode}`, on: shareZip, toggle: () => setShareZip((v) => !v) } : undefined,
  ].filter((c) => !!c);

  const sendSection = (
    <>
      {sites.length > 0 && (
        <label className="block">
          <span className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">Study site</span>
          {sites.length > 1 ? (
            <select value={siteIndex} onChange={(e) => setSiteIndex(Number(e.target.value))} className={`${fieldCls} pr-8`}>
              {sites.map((s, i) => <option key={i} value={i}>{formatSite(s)}</option>)}
            </select>
          ) : (
            <p className="text-sm text-slate-600 dark:text-slate-300">{formatSite(sites[0])}</p>
          )}
        </label>
      )}
      {shareChips.length > 0 && (
        <div>
          <span className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">Also share <span className="font-normal text-slate-400">(helps the team check if you may qualify)</span></span>
          <div className="flex flex-wrap gap-2">
            {shareChips.map((c) => (
              <button
                key={c.key}
                type="button"
                aria-pressed={c.on}
                onClick={c.toggle}
                className={`inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-[0.8125rem] font-medium transition-colors ${
                  c.on
                    ? "border-blue-200 dark:border-blue-500/40 bg-blue-50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300"
                    : "border-slate-200 dark:border-slate-700 text-slate-400 dark:text-slate-500 line-through"
                }`}
              >
                {c.label}
                <XIcon aria-hidden className={`h-3.5 w-3.5 ${c.on ? "" : "rotate-45"} transition-transform`} strokeWidth={2} />
              </button>
            ))}
          </div>
        </div>
      )}
    </>
  );

  const footer = (primary: ReactNode, secondaryLabel = "Cancel", onSecondary = onClose) => (
    <div className="relative mt-6 flex items-center justify-between gap-3">
      <button type="button" onClick={onSecondary} className="text-sm font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white transition-colors">
        {secondaryLabel}
      </button>
      {primary}
    </div>
  );

  const sendButton = (
    <button type="submit" disabled={sending} className={`${CONTACT_CTA} h-10 px-5`}>
      <Send aria-hidden className="h-4 w-4" strokeWidth={2} />
      {sending ? "Sending…" : "Send request"}
    </button>
  );

  const consent = (
    <div className="relative mt-5 flex gap-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 px-3.5 py-3 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
      <ShieldCheck aria-hidden className="mt-px h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" strokeWidth={2} />
      <p>
        {consentText(trialId)}{" "}
        <Link href="/privacy" target="_blank" className="font-medium underline underline-offset-2 hover:text-slate-900 dark:hover:text-white">Privacy</Link>
      </p>
    </div>
  );

  const header = (title: string, sub?: ReactNode) => (
    <div className="relative pr-8">
      <h2 id={titleId} className="text-xl font-semibold leading-snug">
        <span className="bg-gradient-to-r from-blue-600 to-sky-500 bg-clip-text text-transparent">{title}</span>
      </h2>
      {sub && <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{sub}</p>}
    </div>
  );
  const trialLine = (
    <>
      <span className="line-clamp-2 text-slate-700 dark:text-slate-300">{trial.title ?? trialId}</span>
      {trial.title && <span className="font-mono text-xs text-slate-400">{trialId}</span>}
    </>
  );

  const radioRow = <T extends string>(label: string, options: { value: T; label: string; disabled?: boolean }[], value: T | undefined, onChange: (v: T) => void) => (
    <div>
      <span className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">{label}</span>
      <div role="radiogroup" aria-label={label} className="grid grid-cols-2 gap-2">
        {options.map((o) => {
          const checked = value === o.value;
          return (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={checked}
              disabled={o.disabled}
              onClick={() => onChange(o.value)}
              className={`group flex h-10 items-center gap-2.5 rounded-xl border px-3 text-left text-sm font-medium transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${
                checked
                  ? "border-blue-300 dark:border-blue-500/50 bg-blue-50/50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300"
                  : "border-slate-200/80 dark:border-slate-700/70 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-slate-300 dark:hover:border-slate-600"
              }`}
            >
              <span aria-hidden className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border ${checked ? "border-blue-600 bg-blue-600" : "border-slate-300 dark:border-slate-600"}`}>
                <span className={`h-1.5 w-1.5 rounded-full bg-white transition-transform duration-150 ${checked ? "scale-100" : "scale-0"}`} />
              </span>
              {o.label}
            </button>
          );
        })}
      </div>
    </div>
  );

  let body: ReactNode;
  if (view === "success") {
    body = (
      <div className="relative text-center">
        <CircleCheck aria-hidden className="mx-auto h-10 w-10 text-emerald-500" strokeWidth={1.75} />
        <h2 id={titleId} className="mt-3 text-xl font-semibold">Request sent</h2>
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
          The study team may reach out by {effectivePreferred === "phone" ? "phone" : "email"} about this trial. Sending a request doesn&apos;t enroll you.
          This trial is now in your <Link href="/bookmarks" className="font-medium text-blue-600 dark:text-blue-400 hover:underline">Saved Trials</Link>.
        </p>
        <button type="button" onClick={onClose} className={`${CONTACT_CTA} mt-6 h-10 px-6`}>Done</button>
      </div>
    );
  } else if (view === "sent" && contacted) {
    const site = formatSite(contacted.site);
    body = (
      <>
        {header("Contact requested", trialLine)}
        <div className="relative mt-5 flex gap-3 rounded-xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50/60 dark:bg-emerald-500/10 px-4 py-3 text-sm text-emerald-800 dark:text-emerald-200">
          <CircleCheck aria-hidden className="mt-0.5 h-4 w-4 shrink-0" strokeWidth={2} />
          <p>
            You asked to be contacted on {formatSentAt(contacted.sentAt)}{site ? ` (${site})` : ""}. The study team may reach out — there&apos;s no need to send it again unless your details changed.
          </p>
        </div>
        {footer(
          <button type="button" onClick={onClose} className={`${CONTACT_CTA} h-10 px-6`}>Done</button>,
          "Send again",
          () => setView(profile ? "confirm" : "form"),
        )}
      </>
    );
  } else if (view === "confirm" && profile) {
    const methods = [email, phone].filter(Boolean).join(" · ");
    body = (
      <>
        {header("Contact the study team", trialLine)}
        <div className="relative mt-5 space-y-4">
          <div className="flex items-start gap-3 rounded-xl border border-slate-200/80 dark:border-slate-700/70 px-4 py-3">
            <div className="min-w-0 flex-1 text-sm">
              <p className="text-xs text-slate-500 dark:text-slate-400">Send as</p>
              <p className="font-semibold text-slate-900 dark:text-white">{name}</p>
              <p className="truncate text-slate-600 dark:text-slate-300">{methods}</p>
              <p className="text-xs text-slate-500 dark:text-slate-400">Prefers {effectivePreferred === "phone" ? "a phone call" : "email"}</p>
            </div>
            <button type="button" onClick={() => setView("form")} className="inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[0.8125rem] font-semibold text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-500/10">
              <Pencil aria-hidden className="h-3.5 w-3.5" strokeWidth={2} />
              Edit
            </button>
          </div>
          {sendSection}
        </div>
        {consent}
        {errors.submit && <p role="alert" className="relative mt-3 text-sm text-red-600 dark:text-red-400">{errors.submit}</p>}
        {footer(sendButton)}
      </>
    );
  } else {
    body = (
      <>
        {header("Contact the study team", trialLine)}
        <div className="relative mt-5 space-y-4">
          <label className="block">
            <span className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">Name</span>
            <input ref={firstFieldRef} type="text" autoComplete="name" value={name} aria-invalid={!!errors.name}
              onChange={(e) => { setName(e.target.value); setErrors((x) => ({ ...x, name: undefined })); }} className={fieldCls} />
            {errors.name && <span role="alert" className="mt-1 block text-xs text-red-600 dark:text-red-400">{errors.name}</span>}
          </label>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">Email</span>
              <input type="email" autoComplete="email" inputMode="email" value={email} aria-invalid={!!(errors.email || errors.contact)}
                onChange={(e) => { setEmail(e.target.value); setErrors((x) => ({ ...x, email: undefined, contact: undefined })); }} className={fieldCls} />
              {errors.email && <span role="alert" className="mt-1 block text-xs text-red-600 dark:text-red-400">{errors.email}</span>}
            </label>
            <label className="block">
              <span className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">Phone</span>
              <input type="tel" autoComplete="tel" inputMode="tel" value={phone} aria-invalid={!!(errors.phone || errors.contact)}
                onChange={(e) => { setPhone(e.target.value); setErrors((x) => ({ ...x, phone: undefined, contact: undefined })); }} className={fieldCls} />
              {errors.phone && <span role="alert" className="mt-1 block text-xs text-red-600 dark:text-red-400">{errors.phone}</span>}
            </label>
          </div>
          {errors.contact && <p role="alert" className="-mt-2 text-xs text-red-600 dark:text-red-400">{errors.contact}</p>}
          {radioRow("Best way to reach you", PREFERRED_OPTIONS.map((o) => ({ ...o, disabled: o.value === "phone" ? !hasPhone && hasEmail : !hasEmail && hasPhone })), effectivePreferred, setPreferred)}
          {radioRow("I'm asking for", RELATIONSHIP_OPTIONS, relationship, setRelationship)}
          {sendSection}
          <label className="flex items-center gap-2 text-sm text-slate-600 dark:text-slate-300">
            <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500" />
            Remember my details on this device
          </label>
        </div>
        {consent}
        {errors.submit && <p role="alert" className="relative mt-3 text-sm text-red-600 dark:text-red-400">{errors.submit}</p>}
        {footer(sendButton)}
      </>
    );
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[70] overflow-y-auto bg-black/50 backdrop-blur-sm animate-modal-backdrop-in"
      onClick={(e) => { e.stopPropagation(); if (e.target === e.currentTarget) onClose(); }}
      onKeyDown={(e) => {
        // Keep keys from reaching the card (Enter/Space open it) and the details sheet (Esc / arrows).
        e.stopPropagation();
        if (e.key === "Escape") onClose();
      }}
    >
      <div className="flex min-h-full items-center justify-center p-4" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
        <div
          ref={dialogRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
          tabIndex={-1}
          className="relative w-full max-w-md overflow-hidden rounded-2xl border border-blue-100 dark:border-blue-900/40 bg-white dark:bg-slate-900 p-6 shadow-2xl shadow-blue-900/10 text-left text-slate-800 dark:text-slate-100 focus:outline-none animate-modal-card-in"
        >
          <div aria-hidden className="pointer-events-none absolute -top-24 left-1/2 h-48 w-80 -translate-x-1/2 rounded-full bg-gradient-to-r from-blue-400/20 to-sky-300/20 blur-3xl dark:from-blue-500/15 dark:to-sky-400/10" />
          <button type="button" onClick={onClose} aria-label="Close" className="absolute right-4 top-4 z-10 rounded-full p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200">
            <XIcon className="h-4 w-4" strokeWidth={2} />
          </button>
          <form noValidate onSubmit={(e) => { e.preventDefault(); void send(); }}>{body}</form>
        </div>
      </div>
    </div>,
    document.body,
  );
}
