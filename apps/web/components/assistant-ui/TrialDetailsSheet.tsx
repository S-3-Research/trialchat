"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowLeft, MapPin, ExternalLink, Check, X as XIcon, Minus, FileText, ClipboardList, ChevronDown, ChevronLeft,
  ChevronRight, Loader2, ArrowRight, MessageSquareText,
} from "lucide-react";
import type { Trial, TrialLocation, TrialSearchCriteria } from "@/lib/types/trialSearch";
import { buildTrackedUrl } from "@/lib/trackLink";
import { BookmarkButton } from "@/components/bookmarks/BookmarkButton";
import { BarScrollIndicator } from "@/components/ui/BarScrollIndicator";
import { ScrollRow } from "@/components/ui/ScrollRow";
import { ToastScope, ToastSlot } from "@/components/ui/Toast";
import { useSwipeToDismiss } from "@/hooks/useSwipeToDismiss";
import { formatAgeRange, formatInterventions, formatPlace, summarizeMatch, toTitleCase, trialSummary, type MatchItem } from "@/lib/trialDisplay";
import { phaseEntry } from "@/lib/glossary";
import { GlossaryTerm } from "@/components/ui/GlossaryTerm";
import { EligibilityText, InterventionTerms, abbreviatePhase, abbreviateStatus, formatPhase } from "./TrialCard";
import { PANEL_PADDING_X, scrollEdgeBorder } from "./TrialPanelShell";
import { GlassDock } from "./AskInput";
import { useMobileDock } from "@/components/MobileDock";
import { useChatComposerFocus } from "./chatLayoutContext";
import { useExplainScope } from "./SelectionExplain";
import type { AgentRoute } from "@/lib/agentRoute";

const looksLikeUrl = (s: string) => /^https?:\/\//i.test(s);
// Header, body and footer share one centered column so the sheet reads well
// both in the dual layout (~800px) and with the Trial Panel fullscreen.
const COLUMN = "mx-auto w-full max-w-[64rem]";
const LOCATIONS_SHOWN = 3;

function formatDate(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const [y, m, d] = value.split("-").map(Number);
  if (!y) return undefined;
  if (!m) return String(y);
  return new Date(y, m - 1, d || 1).toLocaleDateString(undefined, d ? { year: "numeric", month: "short", day: "numeric" } : { year: "numeric", month: "short" });
}

function siteAddress(l: TrialLocation): string {
  return [formatPlace(l), l.zipcode].filter(Boolean).join(" ");
}

/** The ClinicalTrials.gov record link (may already be wrapped in a /r?to= redirect upstream). */
function registryLink(t: Trial): string | undefined {
  return t.links?.find((l) => /clinicaltrials\.gov/i.test(decodeURIComponent(l))) ?? t.links?.[0];
}

const DIVIDED = "border-t border-slate-200/70 dark:border-slate-700/60 pt-6";

function Section({ title, aside, className = "", children }: { title: string; aside?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section className={className}>
      <div className="flex items-center justify-between gap-3 mb-3">
        <h3 className="text-base font-semibold text-slate-900 dark:text-white">{title}</h3>
        {aside}
      </div>
      {children}
    </section>
  );
}

const TOGGLE_CLS =
  "inline-flex items-center gap-1 text-[0.8125rem] font-semibold text-blue-600 dark:text-blue-400 hover:underline";

function MatchList({ items }: { items: MatchItem[] }) {
  return (
    <ul className="space-y-2">
      {items.map((i) => (
        <li key={i.key} className="flex gap-2">
          {i.status === "met" ? (
            <Check className="w-4 h-4 mt-1 shrink-0 text-emerald-500" strokeWidth={2.75} />
          ) : i.status === "unmet" ? (
            <XIcon className="w-4 h-4 mt-1 shrink-0 text-red-500" strokeWidth={2.75} />
          ) : (
            <Minus className="w-4 h-4 mt-1 shrink-0 text-slate-400" strokeWidth={2.75} />
          )}
          <span className={i.status === "unchecked" ? "text-slate-500 dark:text-slate-400" : undefined}>
            <span className="font-medium">{i.label}</span> — {i.text}
          </span>
        </li>
      ))}
    </ul>
  );
}

const MINI_INPUT =
  "w-24 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 outline-none focus:border-blue-400 dark:focus:border-blue-500 disabled:opacity-50";
const MINI_BTN =
  "rounded-lg px-3 py-1.5 text-[0.8125rem] font-semibold text-blue-700 dark:text-blue-300 bg-blue-50 hover:bg-blue-100 dark:bg-blue-500/15 dark:hover:bg-blue-500/25 transition-colors disabled:opacity-40 disabled:cursor-not-allowed";

function StatusIcon({ status }: { status: MatchItem["status"] | "pending" }) {
  if (status === "met") return <Check className="w-4 h-4 shrink-0 text-emerald-500" strokeWidth={2.75} />;
  if (status === "unmet") return <XIcon className="w-4 h-4 shrink-0 text-red-500" strokeWidth={2.75} />;
  return <Minus className="w-4 h-4 shrink-0 text-slate-400" strokeWidth={2.75} />;
}

/** A tiny inline form (one field + submit) for filling in a missing detail. */
function AddField({ label, inputProps, onSubmit, disabled }: {
  label: string;
  inputProps: React.InputHTMLAttributes<HTMLInputElement>;
  onSubmit: (value: string) => void;
  disabled?: boolean;
}) {
  const [value, setValue] = useState("");
  return (
    <form
      className="mt-1.5 flex items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (value.trim()) onSubmit(value.trim());
      }}
    >
      <input {...inputProps} aria-label={label} value={value} onChange={(e) => setValue(e.target.value)} disabled={disabled} className={MINI_INPUT} />
      <button type="submit" disabled={disabled || !value.trim()} className={MINI_BTN}>
        Check
      </button>
    </form>
  );
}

/**
 * "Your situation": the user's own age / sex / location (from the current
 * search) and how each compares with this trial. Anything missing can be
 * filled in right here — that updates the search (`onUpdate`) and the
 * trial is re-checked against it. Phase / type / status filters follow
 * as a compact list.
 */
function YourSituation({ t, criteria, onUpdate, checking }: {
  t: Trial;
  criteria: TrialSearchCriteria;
  onUpdate?: (patch: Partial<TrialSearchCriteria>) => void;
  checking?: boolean;
}) {
  const match = summarizeMatch(t);
  const byKey = new Map(match.items.map((i) => [i.key, i]));
  const statusOf = (key: string) => byKey.get(key)?.status ?? "unchecked";
  const textOf = (key: string) => byKey.get(key)?.text;
  const trialAges = formatAgeRange(t.min_age, t.max_age);
  const openToAllSexes = !t.sex || t.sex === "all";

  const yourAge =
    criteria.age != null
      ? String(criteria.age)
      : criteria.min_age != null || criteria.max_age != null
      ? `${criteria.min_age ?? 0}–${criteria.max_age ?? "120+"}`
      : undefined;
  const yourSex = criteria.sex && criteria.sex !== "all" ? toTitleCase(criteria.sex) : undefined;
  const place = criteria.zipcode || [criteria.city, criteria.state].filter(Boolean).join(", ") || undefined;
  const yourLocation = place ? (criteria.pref_distance ? `Within ${criteria.pref_distance} mi of ${place}` : `Near ${place}`) : undefined;
  const nearest = t.locations?.[0]?.distance_miles;
  // Just-entered detail the trial's match report hasn't caught up with yet.
  const pending = (key: string, hasValue: boolean) => hasValue && statusOf(key) === "unchecked" && checking;

  type Row = { key: string; label: string; value?: string; status: MatchItem["status"]; text?: string; add?: ReactNode };
  const rows: Row[] = [
    {
      key: "age",
      label: "Age",
      value: yourAge,
      // Nothing to check if the trial has no age limits.
      status: !trialAges ? "met" : yourAge ? statusOf("age") : "unchecked",
      text: !trialAges ? "This trial has no age limit" : pending("age", !!yourAge) ? "Checking…" : yourAge ? textOf("age") : `This trial is for ages ${trialAges}`,
      add:
        trialAges && !yourAge && onUpdate ? (
          <AddField
            label="Your age"
            disabled={checking}
            inputProps={{ type: "number", inputMode: "numeric", min: 1, max: 120, placeholder: "Your age" }}
            onSubmit={(v) => {
              const age = Math.round(Number(v));
              if (age > 0 && age <= 120) onUpdate({ age, min_age: undefined, max_age: undefined });
            }}
          />
        ) : undefined,
    },
    {
      key: "sex",
      label: "Sex",
      value: yourSex,
      status: openToAllSexes ? "met" : yourSex ? statusOf("sex") : "unchecked",
      text: openToAllSexes ? "Open to all sexes" : pending("sex", !!yourSex) ? "Checking…" : yourSex ? textOf("sex") : `This trial is limited to ${t.sex}`,
      add:
        !openToAllSexes && !yourSex && onUpdate ? (
          <div className="mt-1.5 flex gap-2">
            {(["male", "female"] as const).map((sex) => (
              <button key={sex} type="button" disabled={checking} onClick={() => onUpdate({ sex })} className={MINI_BTN}>
                {toTitleCase(sex)}
              </button>
            ))}
          </div>
        ) : undefined,
    },
    {
      key: "location",
      label: "Location",
      value: yourLocation,
      status: yourLocation ? statusOf("location") : "unchecked",
      text: pending("location", !!yourLocation)
        ? "Checking…"
        : yourLocation
        ? nearest != null
          ? `Nearest site is ${nearest} mi away`
          : textOf("location")
        : "Add your ZIP code to see how far each site is",
      add:
        !yourLocation && onUpdate ? (
          <AddField
            label="Your ZIP code"
            disabled={checking}
            inputProps={{ type: "text", inputMode: "numeric", autoComplete: "postal-code", maxLength: 5, placeholder: "ZIP code" }}
            onSubmit={(v) => {
              const zip = v.replace(/\D/g, "").slice(0, 5);
              if (zip.length === 5) onUpdate({ zipcode: zip });
            }}
          />
        ) : undefined,
    },
  ];
  const filters = match.items.filter((i) => !["age", "sex", "location"].includes(i.key) && i.status !== "unchecked");

  return (
    <>
      <ul className="space-y-3.5">
        {rows.map((r) => (
          <li key={r.key} className="flex gap-2.5">
            <span className="mt-1">
              <StatusIcon status={r.status} />
            </span>
            <div className="flex-1 min-w-0">
              <p className="flex items-baseline justify-between gap-3">
                <span className="text-[0.8125rem] text-slate-500 dark:text-slate-400">{r.label}</span>
                <span className={`font-medium text-right ${r.value ? "text-slate-900 dark:text-slate-100" : "text-slate-400 dark:text-slate-500"}`}>
                  {r.value ?? "Not set"}
                </span>
              </p>
              {r.text && (
                <p className={`text-[0.8125rem] leading-snug ${r.status === "unmet" ? "text-red-600 dark:text-red-400" : "text-slate-500 dark:text-slate-400"}`}>
                  {r.text}
                </p>
              )}
              {r.add}
            </div>
          </li>
        ))}
      </ul>
      {filters.length > 0 && (
        <div className="mt-4 pt-3 border-t border-dashed border-slate-200 dark:border-slate-700/60">
          <p className="mb-2 text-[0.8125rem] text-slate-500 dark:text-slate-400">Your search filters</p>
          <MatchList items={filters} />
        </div>
      )}
    </>
  );
}

/**
 * Everything below the sheet's top bar, title block included — it scrolls
 * away with the content so short (mobile portrait) viewports aren't eaten
 * by a fixed multi-line title. Reports when the title has scrolled out so
 * the top bar can show a one-line copy instead. Keyed by trial id so its
 * toggles reset per trial.
 */
/** The trial overview, clamped to four lines with a toggle when it runs longer. */
function SummaryText({ text }: { text: string }) {
  const ref = useRef<HTMLParagraphElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [overflows, setOverflows] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || expanded) return;
    const check = () => setOverflows(el.scrollHeight > el.clientHeight + 1);
    check();
    const observer = new ResizeObserver(check);
    observer.observe(el);
    return () => observer.disconnect();
  }, [text, expanded]);
  return (
    <div className="mt-3 max-w-[75ch]">
      <p ref={ref} className={`whitespace-pre-line text-[0.9375rem] leading-relaxed text-slate-600 dark:text-slate-300 ${expanded ? "" : "line-clamp-4"}`}>
        {text}
      </p>
      {(overflows || expanded) && (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          className="mt-1 inline-flex items-center text-[0.8125rem] font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors"
        >
          {expanded ? "Show less" : "Show more"}
          <ChevronDown className={`w-3.5 h-3.5 ml-0.5 transition-transform ${expanded ? "rotate-180" : ""}`} strokeWidth={2} />
        </button>
      )}
    </div>
  );
}

function DetailsBody({ t, criteria, onUpdateCriteria, checking, onTitleHiddenChange, askRow }: {
  t: Trial;
  criteria?: TrialSearchCriteria;
  onUpdateCriteria?: (patch: Partial<TrialSearchCriteria>) => void;
  checking?: boolean;
  onTitleHiddenChange: (hidden: boolean) => void;
  /** Quick questions + Next step, right under the key facts (when the sheet has no action footer). */
  askRow?: ReactNode;
}) {
  const bodyRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    const root = bodyRef.current;
    const title = titleRef.current;
    if (!root || !title) return;
    const observer = new IntersectionObserver(([entry]) => onTitleHiddenChange(!entry.isIntersecting), { root });
    observer.observe(title);
    return () => {
      observer.disconnect();
      onTitleHiddenChange(false);
    };
  }, [onTitleHiddenChange]);
  const isRecruiting = t.recruitment_status?.toLowerCase() === "recruiting";
  const match = summarizeMatch(t);
  const [matchOpen, setMatchOpen] = useState(match.unmet.length > 0);
  const [allLocations, setAllLocations] = useState(false);

  const nearest = t.locations?.[0];
  const ages = formatAgeRange(t.min_age, t.max_age);
  const phase = t.phases?.[0];
  // The four things people compare first, as large tiles.
  const tiles = ([
    ["Nearest site", nearest?.distance_miles != null ? `${nearest.distance_miles} mi` : nearest ? formatPlace(nearest) : undefined, nearest?.distance_miles != null ? formatPlace(nearest) : undefined, undefined],
    ["Ages", ages, ages ? "years" : undefined, undefined],
    [
      "Phase",
      phase && /\d/.test(phase) ? toTitleCase(abbreviatePhase(phase)) : undefined,
      undefined,
      phase ? <GlossaryTerm entry={phaseEntry(phase)}>{formatPhase(phase)}</GlossaryTerm> : undefined,
    ],
    [
      "Type",
      formatInterventions(t.intervention_types) ?? (t.study_type ? toTitleCase(t.study_type.replace(/_/g, " ")) : undefined),
      t.intervention_types?.length && t.study_type ? toTitleCase(t.study_type.replace(/_/g, " ")) : undefined,
      t.intervention_types?.length ? <InterventionTerms types={t.intervention_types} /> : undefined,
    ],
  ] as const).filter(([, value]) => value);
  const facts = ([
    ["Status", t.recruitment_status ? abbreviateStatus(t.recruitment_status) : undefined],
    ["Sex", t.sex ? (t.sex === "all" ? "All" : toTitleCase(t.sex)) : undefined],
    ["Healthy volunteers", t.allow_healthy_volunteers == null ? undefined : t.allow_healthy_volunteers ? "Accepted" : "Not accepted"],
    ["Start", formatDate(t.start_date)],
    ["Estimated end", formatDate(t.end_date)],
    ["Trial ID", t.id],
  ] as const).filter(([, value]) => value);
  const registry = registryLink(t);
  const otherLinks = [...(t.links ?? []).filter((l) => l !== registry), ...(t.official_links ?? [])];
  const locations = allLocations ? t.locations ?? [] : (t.locations ?? []).slice(0, LOCATIONS_SHOWN);
  const hiddenLocations = (t.locations?.length ?? 0) - LOCATIONS_SHOWN;

  return (
    <div className="relative flex-1 min-h-0">
      <div ref={bodyRef} className={`@container absolute inset-0 overflow-y-auto bar-scroll ${PANEL_PADDING_X} pt-2 md:pt-6`} style={{ paddingBottom: "calc(var(--dock-h, 0px) + 1.5rem)" }}>
        <div className={`${COLUMN} text-[0.9375rem] leading-relaxed text-slate-700 dark:text-slate-300`}>
          <div className="mb-6">
            <div className="flex flex-wrap items-center gap-2 mb-2">
              <span className={`w-2 h-2 rounded-full shrink-0 ${isRecruiting ? "bg-emerald-500" : "bg-slate-300 dark:bg-slate-600"}`} />
              <span className="text-[0.8125rem] font-semibold text-slate-700 dark:text-slate-300">
                {t.recruitment_status ? abbreviateStatus(t.recruitment_status) : "Status unknown"}
              </span>
              {phase && (
                <span className="text-xs font-medium px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-700/60 text-slate-600 dark:text-slate-300">
                  <GlossaryTerm entry={phaseEntry(phase)}>{formatPhase(phase)}</GlossaryTerm>
                </span>
              )}
              {t.id && <span className="text-xs font-mono text-slate-400 dark:text-slate-500">{t.id}</span>}
            </div>
            <h2 ref={titleRef} className="text-xl font-bold leading-snug text-slate-900 dark:text-white">{t.title ?? "Untitled trial"}</h2>
            {t.conditions?.length ? (
              <p className="mt-1.5 text-[0.9375rem] text-slate-500 dark:text-slate-400">
                <span className="text-slate-400 dark:text-slate-500">Conditions: </span>
                {t.conditions.join(", ")}
              </p>
            ) : null}
            <SummaryText text={trialSummary(t)} />
          </div>
          {tiles.length > 0 && (
            <dl className="grid grid-cols-2 @2xl:grid-cols-4 gap-3 mb-6">
              {tiles.map(([label, value, sub, node]) => (
                <div key={label} className="min-w-0 rounded-2xl bg-slate-50 dark:bg-slate-800/60 px-4 py-3">
                  <dt className="text-xs font-medium text-slate-500 dark:text-slate-400">{label}</dt>
                  <dd className="mt-0.5 text-lg font-semibold leading-tight text-slate-900 dark:text-white truncate" title={value}>{node ?? value}</dd>
                  {sub && <p className="text-[0.8125rem] text-slate-500 dark:text-slate-400 truncate">{sub}</p>}
                </div>
              ))}
            </dl>
          )}
          {askRow && (
            <div className="mb-6">
              <p className="mb-2 text-sm font-semibold text-slate-900 dark:text-white">About this trial</p>
              <div className="flex flex-wrap gap-2">{askRow}</div>
            </div>
          )}

          {/* Wide: eligibility on the left, a sticky facts column on the right.
              Narrow: one column — the side column dissolves (`contents`) and
              `order-*` puts location + match before the long eligibility text. */}
          <div className="flex flex-col gap-6 @2xl:grid @2xl:grid-cols-[minmax(0,1fr)_17rem] @2xl:gap-x-10 @2xl:items-start">
            <div className="contents @2xl:block @2xl:col-start-2 @2xl:row-start-1 @2xl:sticky @2xl:top-0 @2xl:space-y-6">
              {t.locations?.length ? (
                <Section className="order-1" title={t.locations.length === 1 ? "Location" : "Locations"}>
                  <ul className="space-y-3">
                    {locations.map((l, i) => (
                      <li key={i} className="flex gap-2.5">
                        <MapPin className="w-4 h-4 mt-1 shrink-0 text-slate-400" strokeWidth={2} />
                        <div className="flex-1 min-w-0">
                          {l.facility_name &&
                            (looksLikeUrl(l.facility_name) ? (
                              <a href={buildTrackedUrl(l.facility_name, { cta: "trial-site-website", trial_id: t.id })} target="_blank" rel="noreferrer" className="font-medium text-blue-600 dark:text-blue-400 hover:underline break-all">
                                {l.facility_name.replace(/^https?:\/\/(www\.)?/i, "")}
                              </a>
                            ) : (
                              <p className="font-medium leading-snug text-slate-900 dark:text-slate-100">{toTitleCase(l.facility_name)}</p>
                            ))}
                          <p className="text-[0.8125rem] text-slate-500 dark:text-slate-400">
                            {siteAddress(l)}
                            {l.recruitment_status && l.recruitment_status !== t.recruitment_status ? ` · ${abbreviateStatus(l.recruitment_status)}` : ""}
                          </p>
                          <p className="text-[0.8125rem]">
                            {l.distance_miles != null && <span className="font-semibold tabular-nums text-slate-900 dark:text-slate-100">{l.distance_miles} mi</span>}
                            {l.distance_miles != null && l.map_link && <span className="text-slate-400"> · </span>}
                            {l.map_link && (
                              <a href={buildTrackedUrl(l.map_link, { cta: "trial-site-map", trial_id: t.id })} target="_blank" rel="noreferrer" className="text-blue-600 dark:text-blue-400 hover:underline">
                                Map
                              </a>
                            )}
                          </p>
                        </div>
                      </li>
                    ))}
                  </ul>
                  {hiddenLocations > 0 && (
                    <button type="button" className={`${TOGGLE_CLS} mt-3`} aria-expanded={allLocations} onClick={() => setAllLocations((v) => !v)}>
                      {allLocations ? "Show fewer" : `Show all ${t.locations.length} locations`}
                      <ChevronDown className={`w-3.5 h-3.5 transition-transform ${allLocations ? "rotate-180" : ""}`} strokeWidth={2} />
                    </button>
                  )}
                </Section>
              ) : null}

              {criteria ? (
                <Section
                  className={`order-2 ${DIVIDED}`}
                  title="Your situation"
                  aside={
                    checking ? (
                      <span role="status" className="inline-flex items-center gap-1.5 text-[0.8125rem] text-slate-500 dark:text-slate-400">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={2} />
                        Checking…
                      </span>
                    ) : undefined
                  }
                >
                  <YourSituation t={t} criteria={criteria} onUpdate={onUpdateCriteria} checking={checking} />
                </Section>
              ) : match.items.length > 0 ? (
                <Section
                  className={`order-2 ${DIVIDED}`}
                  title="Your match"
                  aside={
                    match.unmet.length === 0 ? (
                      <button type="button" className={TOGGLE_CLS} aria-expanded={matchOpen} onClick={() => setMatchOpen((v) => !v)}>
                        {matchOpen ? "Hide" : "Details"}
                        <ChevronDown className={`w-3.5 h-3.5 transition-transform ${matchOpen ? "rotate-180" : ""}`} strokeWidth={2} />
                      </button>
                    ) : undefined
                  }
                >
                  {match.unmet.length === 0 && (
                    <p>
                      {match.met.length > 0 ? (
                        <span className="inline-flex items-center gap-2 font-medium text-slate-900 dark:text-slate-100">
                          <Check className="w-4 h-4 shrink-0 text-emerald-500" strokeWidth={2.75} />
                          Matches {match.met.length === 1 ? "the criterion" : `all ${match.met.length} criteria`} you set
                        </span>
                      ) : (
                        <span>No criteria to check yet.</span>
                      )}
                      {match.unchecked.length > 0 && (
                        <span className="block text-[0.8125rem] text-slate-500 dark:text-slate-400">{match.unchecked.length} not checked</span>
                      )}
                    </p>
                  )}
                  {matchOpen && (
                    <div className={match.unmet.length === 0 ? "mt-3" : undefined}>
                      <MatchList items={match.items} />
                    </div>
                  )}
                </Section>
              ) : null}

              {facts.length > 0 && (
                <Section className={`order-4 ${DIVIDED}`} title="More details">
                  <dl className="space-y-1.5">
                    {facts.map(([label, value]) => (
                      <div key={label} className="flex justify-between gap-4">
                        <dt className="text-slate-500 dark:text-slate-400">{label}</dt>
                        <dd className="font-medium text-right text-slate-900 dark:text-slate-100">{value}</dd>
                      </div>
                    ))}
                  </dl>
                </Section>
              )}

              {(registry || otherLinks.length > 0) && (
                <Section className={`order-5 ${DIVIDED}`} title="Links">
                  <div className="flex flex-col gap-2">
                    {registry && (
                      <a href={buildTrackedUrl(registry, { cta: "trial-registry-link", trial_id: t.id })} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-blue-600 dark:text-blue-400 hover:underline">
                        <ExternalLink className="w-3.5 h-3.5 shrink-0" strokeWidth={2} />
                        View on ClinicalTrials.gov
                      </a>
                    )}
                    {otherLinks.map((href) => (
                      <a key={href} href={buildTrackedUrl(href, { cta: "trial-official-link", trial_id: t.id })} target="_blank" rel="noreferrer" className="inline-flex items-start gap-1.5 text-blue-600 dark:text-blue-400 hover:underline break-all">
                        <ExternalLink className="w-3.5 h-3.5 mt-1 shrink-0" strokeWidth={2} />
                        {decodeURIComponent(href.replace(/^.*[?&]to=/, "")).replace(/^https?:\/\/(www\.)?/i, "")}
                      </a>
                    ))}
                  </div>
                </Section>
              )}
            </div>

            {/* Its own query container: inclusion/exclusion sit side by side
                only when THIS column (not the whole sheet) is wide enough. */}
            <div className={`@container order-3 min-w-0 ${DIVIDED} @2xl:order-none @2xl:col-start-1 @2xl:row-start-1 @2xl:border-t-0 @2xl:pt-0`}>
              <Section title="Eligibility">
                {t.eligibility_summary ? (
                  <EligibilityText text={t.eligibility_summary} columns />
                ) : (
                  <p className="text-slate-500 dark:text-slate-400">No eligibility details were provided for this trial.</p>
                )}
              </Section>
            </div>
          </div>
        </div>
      </div>
      <BarScrollIndicator target={bodyRef} />
    </div>
  );
}

const QUICK_QUESTIONS = [
  { label: "Summarize", question: "Give me a plain-language summary", Icon: FileText },
  { label: "Explain eligibility", question: "Explain the eligibility criteria in plain language", Icon: ClipboardList },
] as const;

/**
 * The sheet's ask actions. Every question names the trial explicitly, so
 * it's scoped to it without the trial having to be pinned first.
 *
 * - Chat docked beside Trials: a footer row on the same baseline as the
 *   Chat composer (whose box is the one ask box): questions on the left, led
 *   by "Ask in chat", which moves the user to the composer with this trial as
 *   its "Re:" scope (pinned via `onPin`) or, when it can't be pinned, named
 *   in a prefilled draft; Save / Next step on the right.
 * - Otherwise (mobile, Chat minimized) the Trials ask bar floats over the
 *   sheet (TrialsDock), so there's no footer: the quick questions and Next
 *   step sit under the key facts, Save in the top bar.
 */
const ACTION_BASE =
  "inline-flex items-center gap-2 h-10 rounded-full px-4 text-sm font-semibold transition-[color,background-color,transform] duration-150 active:scale-[0.97] disabled:opacity-40 disabled:cursor-not-allowed disabled:active:scale-100";
/** One-tap questions. */
const ACTION_ASK = `${ACTION_BASE} text-blue-700 dark:text-blue-300 bg-blue-50 hover:bg-blue-100 dark:bg-blue-500/15 dark:hover:bg-blue-500/25`;
/** The way into the composer: the footer's one solid button, matching the composer's Send. */
const ACTION_PRIMARY = `${ACTION_BASE} text-white bg-blue-600 hover:bg-blue-700`;
/** Done to the trial rather than asked about it (Save, Next step); the ask pill's white-and-hairline material. */
const ACTION_NEUTRAL = `${ACTION_BASE} text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-700/70 hover:bg-slate-50 dark:hover:bg-slate-800`;
/** Save once saved: the same pill, in the cards' "Saved" blue. */
const ACTION_SAVED = `${ACTION_BASE} text-blue-600 dark:text-blue-400 bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-500/40 hover:bg-blue-50 dark:hover:bg-blue-500/10`;
/** Save in the compact top bar: same toggle, header-sized. */
const HEADER_SAVE = (saved: boolean) =>
  `inline-flex items-center gap-1.5 h-8 rounded-full px-2.5 @md:px-3 text-[0.8125rem] font-semibold border transition-[color,background-color,transform] duration-150 active:scale-[0.97] ${
    saved
      ? "text-blue-600 dark:text-blue-400 border-blue-200 dark:border-blue-500/40 hover:bg-blue-50 dark:hover:bg-blue-500/10"
      : "text-slate-700 dark:text-slate-200 border-slate-200/80 dark:border-slate-700/70 hover:bg-slate-50 dark:hover:bg-slate-800"
  }`;

const trialName = (t: Trial) => t.title ?? t.id ?? "this trial";

function QuickQuestions({ t, disabled, onAsk }: { t: Trial; disabled?: boolean; onAsk: (question: string, route?: AgentRoute) => void }) {
  return QUICK_QUESTIONS.map(({ label, question: q, Icon }) => (
    <button key={label} type="button" disabled={disabled} title={disabled ? "Available when the current reply finishes" : undefined} onClick={() => onAsk(`${q} for "${trialName(t)}".`, "trial_qa")} className={ACTION_ASK}>
      <Icon className="w-4 h-4" strokeWidth={2} />
      {label}
    </button>
  ));
}

function AskBox({ t, disabled, onAsk, onPin, actions }: {
  t: Trial;
  disabled?: boolean;
  onAsk?: (question: string, route?: AgentRoute) => void;
  onPin?: () => boolean;
  /** Save / Next step. */
  actions: ReactNode;
}) {
  const about = `About "${trialName(t)}"${t.id && t.title ? ` (${t.id})` : ""}: `;
  const focusChat = useChatComposerFocus();
  return (
    <div className={`${COLUMN} @container flex min-h-14 items-center gap-2`}>
      <ScrollRow className="flex-1 gap-2">
        {onAsk && focusChat && (
          // Only pins and moves to the composer — nothing is sent, so it works mid-reply too.
          <button type="button" onClick={() => focusChat(onPin?.() ? undefined : about)} className={ACTION_PRIMARY}>
            <MessageSquareText className="w-4 h-4" strokeWidth={2} />
            Ask in chat
          </button>
        )}
        {onAsk && <QuickQuestions t={t} disabled={disabled} onAsk={onAsk} />}
      </ScrollRow>
      <div className="flex shrink-0 items-center gap-2">{actions}</div>
    </div>
  );
}

const NAV_BTN =
  "p-1.5 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors disabled:opacity-30 disabled:hover:bg-transparent disabled:cursor-not-allowed";

/**
 * Details view for one trial, built only from what the search result
 * already carries (no extra fetch). Slides over the whole Trial Panel —
 * like a page within it, with "Back to results" and previous/next
 * controls — so Chat stays visible beside it.
 */
export function TrialDetailsSheet({
  trial,
  open,
  onClose,
  onAsk,
  onPin,
  askDisabled,
  position,
  onPrev,
  onNext,
  criteria,
  onUpdateCriteria,
  checking,
  sourceThreadId,
  sourceSearchId,
  backLabel = "Back to results",
  showBookmark = true,
}: {
  trial: Trial | undefined;
  open: boolean;
  onClose: () => void;
  /** Sends a question about this trial (already naming it) to Chat. Omit to hide the ask box.
   * `route` is set for the preset quick questions; free text is left to the classifier. */
  onAsk?: (question: string, route?: AgentRoute) => void;
  /** Pins this trial as Chat's "Re:" scope, for "Ask in chat" while Chat is docked beside Trials. False if it can't be pinned. */
  onPin?: () => boolean;
  /** True while a Chat answer is in flight. */
  askDisabled?: boolean;
  /** Where this trial sits in the result list ("2 of 9"). */
  position?: { index: number; total: number };
  /** Step to the neighbouring result; undefined at either end. Also bound to ← / →. */
  onPrev?: () => void;
  onNext?: () => void;
  /** The current search's criteria, for "Your situation". */
  criteria?: TrialSearchCriteria;
  /** Fill in a missing detail from the sheet; re-runs the search. */
  onUpdateCriteria?: (patch: Partial<TrialSearchCriteria>) => void;
  /** True while that re-check is running. */
  checking?: boolean;
  sourceThreadId?: string;
  sourceSearchId?: string;
  backLabel?: string;
  /** False for bookmark snapshots, which must never mutate live bookmarks. */
  showBookmark?: boolean;
}) {
  const backRef = useRef<HTMLButtonElement>(null);
  // Keep rendering the last trial while the sheet slides out.
  const [shown, setShown] = useState(trial);
  const [shownPosition, setShownPosition] = useState(position);
  useEffect(() => {
    if (trial) {
      setShown(trial);
      setShownPosition(position);
    }
  }, [trial, position]);
  const t = trial ?? shown;
  const pos = trial ? position : shownPosition;

  useEffect(() => {
    if (!open) return;
    // preventScroll: at this moment the sheet is still at translateX(100%)
    // (off to the right), so a plain focus() makes the browser scroll the
    // overflow-hidden panel card sideways to reveal it — the whole Trial
    // Panel visibly jerked left and slid back as the sheet animated in.
    backRef.current?.focus({ preventScroll: true });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") return onClose();
      // Don't hijack arrows while typing (e.g. in the Chat composer).
      // (`target` can be window/document, which have no `closest`.)
      if (e.target instanceof Element && e.target.closest("input, textarea, select, [contenteditable='true']")) return;
      if (e.key === "ArrowLeft" && onPrev) onPrev();
      if (e.key === "ArrowRight" && onNext) onNext();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose, onPrev, onNext]);

  const [titleHidden, setTitleHidden] = useState(false);
  // Narrow sheets: "Back to results" → "Results" (same "‹ Page" form as Chat's "‹ Trials").
  const shortBackLabel = backLabel.replace(/^back to\s+/i, "").replace(/^./, (c) => c.toUpperCase());
  const sheetRef = useRef<HTMLDivElement>(null);
  useSwipeToDismiss(sheetRef, open, onClose, { direction: "right" });
  // The Trials ask bar floats over this sheet (see TrialsDock): no footer of our own.
  const docked = !!useMobileDock();
  const explainRef = useExplainScope(
    onAsk
      ? {
          send: (text) => onAsk(`Explain this from "${t?.title ?? t?.id ?? "this trial"}": "${text}"`, "trial_qa"),
          disabled: askDisabled || !open,
        }
      : undefined,
  );
  return (
    <div
      ref={sheetRef}
      role="dialog"
      aria-label={t?.title ? `Trial details: ${t.title}` : "Trial details"}
      // `inert` while closed: the parked sheet keeps its content (for the
      // slide-out) but must not be focusable or announced.
      inert={!open}
      className={`absolute inset-0 z-20 flex flex-col bg-white dark:bg-[#181D26] transition-[translate] duration-200 ease-out motion-reduce:transition-none ${
        open ? "translate-x-0" : "translate-x-full"
      }`}
    >
      {t && (
        <ToastScope name="details">
          {/* One-line bar; the full title block scrolls with the body. */}
          <div className={`@container shrink-0 ${PANEL_PADDING_X} pt-3.5 lg:pt-[22px] pb-3 border-b ${scrollEdgeBorder(titleHidden)}`}>
            <div className={`${COLUMN} flex items-center gap-3`}>
                <button
                  ref={backRef}
                  type="button"
                  onClick={onClose}
                  aria-label={backLabel}
                  className="-ml-2 shrink-0 inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
                >
                  <ArrowLeft className="w-4 h-4" strokeWidth={2} />
                  <span className="@md:hidden">{shortBackLabel}</span>
                  <span className="hidden @md:inline">{backLabel}</span>
                </button>
                <p
                  aria-hidden
                  className={`min-w-0 flex-1 truncate text-lg leading-7 font-semibold text-slate-900 dark:text-white transition-opacity duration-150 motion-reduce:transition-none ${
                    titleHidden ? "opacity-100" : "opacity-0"
                  }`}
                >
                  {t.title ?? "Untitled trial"}
                </p>
                {docked && t.id && showBookmark && (
                  <BookmarkButton
                    trial={t}
                    sourceThreadId={sourceThreadId}
                    sourceSearchId={sourceSearchId}
                    showLabel
                    iconClassName="w-4 h-4"
                    pillClassName={HEADER_SAVE}
                    labelClassName="hidden @md:inline"
                  />
                )}
                {pos && pos.total > 1 && (
                  <div className="-mr-1.5 shrink-0 flex items-center gap-0.5">
                    <button type="button" className={NAV_BTN} onClick={onPrev} disabled={!onPrev} aria-label="Previous trial" title="Previous trial (←)">
                      <ChevronLeft className="w-4 h-4" strokeWidth={2} />
                    </button>
                    <span className="px-1 text-[0.8125rem] font-medium tabular-nums text-slate-500 dark:text-slate-400">
                      {pos.index + 1} of {pos.total}
                    </span>
                    <button type="button" className={NAV_BTN} onClick={onNext} disabled={!onNext} aria-label="Next trial" title="Next trial (→)">
                      <ChevronRight className="w-4 h-4" strokeWidth={2} />
                    </button>
                  </div>
                )}
            </div>
          </div>

          {/* The body scrolls under the frosted ask bar; toasts float just above it. */}
          <div ref={explainRef} className="relative flex-1 min-h-0 flex flex-col">
          <DetailsBody
            key={t.id ?? t.title}
            t={t}
            criteria={criteria}
            onUpdateCriteria={onUpdateCriteria}
            checking={checking}
            onTitleHiddenChange={setTitleHidden}
            askRow={docked ? (
              <>
                {onAsk && <QuickQuestions t={t} disabled={askDisabled} onAsk={onAsk} />}
                {/* Placeholder for an upcoming "what to do next" flow. */}
                <button type="button" className={ACTION_NEUTRAL} onClick={() => {}}>
                  Next step
                  <ArrowRight className="w-4 h-4" strokeWidth={2} />
                </button>
              </>
            ) : undefined}
          />
          {docked ? (
            <div className="pointer-events-none absolute inset-x-0 z-30 flex justify-center px-4" style={{ bottom: "calc(var(--dock-h, 0px) + 0.75rem)" }}>
              <ToastSlot active={open} />
            </div>
          ) : (
          <GlassDock above={<ToastSlot active={open} />}>
          <div className={`${PANEL_PADDING_X} pt-5 pb-6`}>
            <AskBox
              key={t.id ?? t.title}
              t={t}
              disabled={askDisabled}
              onAsk={onAsk}
              onPin={onPin}
              actions={
                <>
                  {t.id && showBookmark && (
                    <BookmarkButton
                      trial={t}
                      sourceThreadId={sourceThreadId}
                      sourceSearchId={sourceSearchId}
                      showLabel
                      iconClassName="w-4 h-4"
                      pillClassName={(saved) => (saved ? ACTION_SAVED : ACTION_NEUTRAL)}
                      labelClassName="hidden @2xl:inline"
                    />
                  )}
                  {/* Placeholder for an upcoming "what to do next" flow. */}
                  <button type="button" className={ACTION_NEUTRAL} onClick={() => {}}>
                    Next step
                    <ArrowRight className="w-4 h-4" strokeWidth={2} />
                  </button>
                </>
              }
            />
          </div>
          </GlassDock>
          )}
          </div>
        </ToastScope>
      )}
    </div>
  );
}
