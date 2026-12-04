"use client";
import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { useReducedMotion } from "motion/react";
import { createPortal } from "react-dom";
import { X as XIcon, Bookmark, Check, ExternalLink, MessageCircle, FileText, ClipboardList, ChevronDown, MessageSquarePlus, MessageSquareX, CircleCheck, CircleX } from "lucide-react";
import type { Trial } from "@/lib/types/trialSearch";
import { buildTrackedUrl } from "@/lib/trackLink";
import { BookmarkButton } from "@/components/bookmarks/BookmarkButton";
import { ThinkingRing } from "@/components/ui/ThinkingRing";
import { ContactSiteButton } from "@/components/contact/ContactSiteButton";
import type { AgentRoute } from "@/lib/agentRoute";
import { hasSelectionWithin, useExplainScope } from "@/components/assistant-ui/SelectionExplain";
import { GlossaryTerm } from "@/components/ui/GlossaryTerm";
import { GlossaryText } from "@/components/ui/GlossaryText";
import { findFirstGlossaryTerms, interventionEntry, phaseEntry } from "@/lib/glossary";
import { displayedInterventionTypes, formatAgeRange, formatIntervention, formatPlace, summarizeMatch, toTitleCase, trialSummary } from "@/lib/trialDisplay";

export { toTitleCase };

/** "Drug, Behavioral" with a glossary explanation on each type. */
export function InterventionTerms({ types, max }: { types: string[] | undefined; max?: number }) {
  return displayedInterventionTypes(types, max).map((type, i) => (
    <span key={type}>
      {i > 0 && ", "}
      <GlossaryTerm entry={interventionEntry(type)}>{formatIntervention(type)}</GlossaryTerm>
    </span>
  ));
}

/** "phase_2_phase_3" → "Ph. 2/3"-style short form for the phase badge. */
export function abbreviatePhase(phase: string): string {
  const nums = phase.match(/\d+/g);
  if (!nums?.length) return phase.replace(/_/g, " ");
  return `Phase ${nums.join("/")}`;
}

/** Display label for a phase: "Phase 2", "Phase 1/2", "N/A". */
export function formatPhase(phase: string): string {
  return /^(n\/?a|not_applicable)$/i.test(phase.trim()) ? "N/A" : toTitleCase(abbreviatePhase(phase));
}

/** Shortens verbose recruitment_status enum values for the compact badge. */
export function abbreviateStatus(status: string): string {
  const map: Record<string, string> = {
    recruiting: "Recruiting",
    not_yet_recruiting: "Not yet recruiting",
    active_not_recruiting: "Active",
    enrolling_by_invitation: "By invitation",
    completed: "Completed",
    terminated: "Terminated",
    suspended: "Suspended",
    withdrawn: "Withdrawn",
    unknown_status: "Unknown",
  };
  return map[status.toLowerCase()] ?? status.replace(/_/g, " ");
}

/**
 * Trial `eligibility_summary` is free text from the source API, but it
 * reliably contains "Inclusion Criteria" / "Exclusion Criteria" (and "Key
 * Inclusion/Exclusion Criteria") markers we can split on to render labeled
 * sections instead of one dense, unformatted blob. Lines within a section
 * that look like list items (leading "-", "*", bullet, or "1.") render as
 * a real bulleted list; everything else stays as plain paragraphs.
 */
const CRITERIA_HEADING_RE = /^(key\s+)?(inclusion|exclusion)\s+criteria\s*:?$/i;
const CRITERIA_INLINE_RE = /^\s*((?:key\s+)?(?:inclusion|exclusion)\s+criteria)\s*:?\s*(.*)$/i;
const LIST_ITEM_RE = /^(?:[-*\u2022]|\d+[.)])\s+(.*)$/;

type EligibilitySection = { heading: string | null; lines: string[] };

// Bottom action-button row; the negative margin (half the row minus half a text line) centres the buttons on the summary's last line.
const ACTION_ROW_CLS = "min-h-8 [@media(hover:none)]:min-h-10 @lg:-mb-1.5 @lg:[@media(hover:none)]:-mb-2.5";
const MENU_ITEM_CLS =
  "flex w-full items-center gap-2 text-left px-3 py-2 [@media(hover:none)]:py-3 text-[0.8125rem] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 disabled:hover:bg-transparent disabled:cursor-not-allowed";

function parseEligibilityText(text: string): EligibilitySection[] {
  const rawLines = text
    .split(/\r?\n/)
    .flatMap((line) => {
      // Some sources run headings inline with the following sentence
      // ("Inclusion Criteria: Age 18+...") rather than on their own line.
      const inline = line.match(CRITERIA_INLINE_RE);
      if (inline) return inline[2] ? [inline[1], inline[2]] : [inline[1]];
      return [line];
    })
    .map((l) => l.trim())
    .filter(Boolean);

  const sections: EligibilitySection[] = [];
  let current: EligibilitySection = { heading: null, lines: [] };
  for (const line of rawLines) {
    if (CRITERIA_HEADING_RE.test(line)) {
      if (current.heading || current.lines.length) sections.push(current);
      current = { heading: toTitleCase(line.replace(/:$/, "")), lines: [] };
    } else {
      current.lines.push(line);
    }
  }
  if (current.heading || current.lines.length) sections.push(current);
  return sections.length ? sections : [{ heading: null, lines: rawLines }];
}

/**
 * `columns`: lay inclusion and exclusion out side by side (each in a tinted
 * box) when the nearest `@container` ancestor is wide enough; stacked
 * otherwise. Without it, sections are a plain vertical list.
 */
export function EligibilityText({ text, columns }: { text: string; columns?: boolean }) {
  const sections = parseEligibilityText(text);
  return (
    <div className={columns ? "grid items-start gap-4 @xl:grid-cols-2" : "space-y-3"}>
      {sections.map((section, i) => {
        const isList = section.lines.some((line) => LIST_ITEM_RE.test(line));
        const texts = section.lines.map((line) => (isList ? line.match(LIST_ITEM_RE)?.[1] ?? line : line));
        // Dictionary terms are marked once per section.
        const matches = findFirstGlossaryTerms(texts);
        const box = !columns
          ? undefined
          : !section.heading
          ? "@xl:col-span-2"
          : /exclusion/i.test(section.heading)
          ? "rounded-2xl p-4 bg-rose-50/70 dark:bg-rose-500/10"
          : "rounded-2xl p-4 bg-emerald-50/70 dark:bg-emerald-500/10";
        return (
          <div key={i} className={box}>
            {section.heading && (
              <h4 className="flex items-center gap-1.5 text-[0.875em] font-semibold text-slate-800 dark:text-slate-100 mb-1.5">
                {/exclusion/i.test(section.heading) ? (
                  <CircleX className="w-4 h-4 shrink-0 text-red-500" strokeWidth={2} />
                ) : /inclusion/i.test(section.heading) ? (
                  <CircleCheck className="w-4 h-4 shrink-0 text-emerald-500" strokeWidth={2} />
                ) : null}
                {section.heading}
              </h4>
            )}
            {isList ? (
              <ul className="list-disc pl-4 space-y-1">
                {texts.map((text, j) => (
                  <li key={j} className="leading-relaxed">
                    <GlossaryText text={text} matches={matches[j]} />
                  </li>
                ))}
              </ul>
            ) : (
              texts.map((text, j) => (
                <p key={j} className="leading-relaxed">
                  <GlossaryText text={text} matches={matches[j]} />
                </p>
              ))
            )}
          </div>
        );
      })}
    </div>
  );
}

/**
 * One search result, rendered as a full-width list row (not a card): what
 * kind of trial it is and its title on the left, how far the nearest site
 * is on the right. Only information that differs between results is shown —
 * the recruitment status when it isn't the same for every row, and match
 * criteria only when one is NOT met.
 */
export function TrialCard({
  trial,
  index,
  selected,
  asked,
  locked,
  onToggleSelect,
  onAsked,
  onAsk,
  sourceThreadId,
  sourceSearchId,
  mode = "search-results",
  onOpenDetails,
  showStatus = true,
  savedLabel,
  note,
  onBookmarkToggle,
}: {
  trial: Trial;
  index: number;
  selected: boolean;
  asked: boolean;
  locked: boolean;
  onToggleSelect: () => void;
  onAsked: () => void;
  /** `route` is set for preset questions whose graph branch is known up front. */
  onAsk: (question: string, route?: AgentRoute) => void;
  sourceThreadId?: string;
  sourceSearchId?: string;
  /** `saved`: the /bookmarks page — a checkbox replaces the "#N" index, no inline details, no "In chat" badge.
   * `bookmark-snapshot`: a scoped conversation's fixed trials — no bookmark toggle and no "Ask my own question" pin. */
  mode?: "search-results" | "bookmark-snapshot" | "saved";
  /** Opens the details sheet; without it, "View details" expands inline. */
  onOpenDetails?: () => void;
  /** False when every result shares the same status (then only non-recruiting trials are labelled). */
  showStatus?: boolean;
  /** `saved` mode: e.g. "Saved 2d ago", shown under the location. */
  savedLabel?: string;
  /** `saved` mode: shown in place of the summary when the trial has no saved details (e.g. legacy bookmarks without a snapshot). */
  note?: string;
  /** Overrides the bookmark button's own add/remove (see BookmarkButton's `onToggle`). */
  onBookmarkToggle?: (next: boolean) => void;
}) {
  const isSaved = mode === "saved";
  const isSnapshot = mode === "bookmark-snapshot";
  const hasSaveCorner = !!trial.id && !isSnapshot;
  const [expanded, setExpanded] = useState(false);
  // The Ask menu is portalled to <body> and positioned from the trigger's
  // rect: rows are their own containing block / stacking context (entrance
  // transform + container query), which would otherwise clip the menu to
  // the row, hide it under the next row, and shrink the click-outside
  // backdrop to the row's box. Opens upward unless there's no room above.
  const [askMenu, setAskMenu] = useState<{ right: number; top?: number; bottom?: number } | null>(null);
  const askMenuOpen = askMenu !== null;
  useEffect(() => {
    if (!askMenuOpen) return;
    // Fixed-positioned, so it can't follow the row: close on scroll/resize.
    const close = () => setAskMenu(null);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
      window.removeEventListener("keydown", onKey);
    };
  }, [askMenuOpen]);
  const phase = trial.phases?.[0];
  const ages = formatAgeRange(trial.min_age, trial.max_age);
  const trialLabel = trial.title ?? trial.id ?? "this trial";
  const isRecruiting = trial.recruitment_status?.toLowerCase() === "recruiting";

  /**
   * "Ask TrialChat" presets (Summary/Eligibility) are fire-and-forget:
   * they send a fully-formed question immediately (naming the trial
   * explicitly) and mark the trial as "being asked" via `onAsked()` — a
   * concept fully separate from the persistent multi-select: it adds the
   * breathing "working on it" outline and an "Answering…" badge on top of
   * the (static) blue selection highlight; while the run lasts, further
   * preset questions wait (`locked`) but the card stays usable (see
   * TrialPanel's `askedTrialIds` handling). Clicking the card itself
   * toggles persistent selection — highlight + composer pill — and
   * supports selecting up to MAX_SELECTED_TRIALS trials for comparison.
   */
  const sendPresetQuestion = (question: string) => (e: React.MouseEvent) => {
    e.stopPropagation();
    setAskMenu(null);
    if (locked) return;
    onAsked();
    onAsk(`${question} for "${trialLabel}".`, "trial_qa");
  };
  const cardRef = useRef<HTMLDivElement | null>(null);
  const explainRef = useExplainScope({
    send: (text) => {
      if (locked) return;
      onAsked();
      onAsk(`Explain this from "${trialLabel}": "${text}"`, "trial_qa");
    },
    disabled: locked,
  });
  const setCardRef = useCallback(
    (el: HTMLDivElement | null) => {
      cardRef.current = el;
      explainRef(el);
    },
    [explainRef],
  );
  // A drag-select ends in a click on the card: keep the selection instead of opening details.
  const activate = () => {
    if (hasSelectionWithin(cardRef.current)) return;
    (onOpenDetails ?? onToggleSelect)();
  };
  // While a run is in flight the list stays fully usable — open details,
  // save, pin for the next question; the "Answering…" outline is what marks
  // the trial(s) the reply is about. Only sending another question waits
  // (`locked` disables the preset questions).
  const nearest = trial.locations?.[0]; // locations are sorted nearest-first
  const place = nearest ? formatPlace(nearest) : undefined;
  const moreSites = (trial.locations?.length ?? 0) - 1;
  const unmet = summarizeMatch(trial).unmet;
  const statusShown = showStatus || !isRecruiting;
  const kicker = ([
    ["phase", phase ? <GlossaryTerm entry={phaseEntry(phase)}>{formatPhase(phase)}</GlossaryTerm> : undefined],
    [
      "type",
      trial.intervention_types?.length ? (
        <InterventionTerms types={trial.intervention_types} max={2} />
      ) : trial.study_type ? (
        toTitleCase(trial.study_type.replace(/_/g, " "))
      ) : undefined,
    ],
    ["ages", ages ? `Ages ${ages}` : undefined],
  ] as const).filter(([, node]) => node);

  return (
    <div
      ref={setCardRef}
      className={`group/card @container relative rounded-2xl border flex flex-col p-5 ${isSaved ? "h-full" : ""} animate-trial-card-enter transition-[translate,box-shadow,border-color,background-color] duration-200 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50 focus-visible:ring-offset-2 focus-visible:ring-offset-white dark:focus-visible:ring-offset-slate-900 cursor-pointer hover:-translate-y-px motion-reduce:hover:translate-y-0 hover:shadow-[0_8px_24px_-10px_rgba(15,23,42,0.14)] dark:hover:shadow-[0_8px_24px_-10px_rgba(0,0,0,0.5)] ${
        asked || selected
          ? "border-blue-300 dark:border-blue-500/50 bg-blue-50/50 dark:bg-blue-500/10"
          : `border-slate-200/80 dark:border-slate-700/70 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-600`
      }`}
      tabIndex={0}
      {...(isSaved ? { role: "checkbox", "aria-checked": selected } : {})}
      aria-label={`${trial.title ?? trial.id ?? "Trial"}${selected && !isSaved ? ", highlighted" : ""}`}
      onKeyDown={(e) => { if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); (onOpenDetails ?? onToggleSelect)(); } }}
      onClick={activate}
    >
      {/* Chat is answering about this trial: the shared "working on it" outline (plus the "Answering…" badge below). */}
      <ThinkingRing active={asked} />

      {/* Save is a quarter-circle tab filling the card's top-right corner (see saveCornerClass),
          inside the corner's padding so it never covers the location on the first line.
          Bookmark snapshots never mutate live bookmarks. */}
      {hasSaveCorner && (
        // `rounded-[inherit]` here and on the tooltip's wrapper span (`*:`) carries the card's radius down to the tab.
        <div className="absolute right-0 top-0 z-10 rounded-[inherit] *:rounded-[inherit]">
          <BookmarkButton
            trial={trial}
            sourceThreadId={sourceThreadId}
            sourceSearchId={sourceSearchId}
            onToggle={onBookmarkToggle}
            pillClassName={saveCornerClass}
            renderIcon={(saved, ready) => <SaveCornerIcon saved={saved} ready={ready} />}
          />
        </div>
      )}

      <div className="flex flex-1 flex-col gap-3 @lg:flex-row @lg:gap-5">
        {/* What it is */}
        <div className="flex flex-1 min-w-0 flex-col">
          <p className={`flex flex-wrap items-center gap-x-1.5 gap-y-0.5 mb-2 text-[0.8125rem] text-slate-500 dark:text-slate-400`}>
            {isSaved ? (
              <span
                aria-hidden
                className={`mr-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-[5px] border transition-colors duration-150 ${
                  selected
                    ? "border-blue-600 bg-blue-600 text-white"
                    : "border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-transparent group-hover/card:border-slate-400 dark:group-hover/card:border-slate-500"
                }`}
              >
                <Check className="h-3 w-3" strokeWidth={3} />
              </span>
            ) : (
              /* Result number stays: chat answers may refer to "#2". */
              <span className="font-mono text-xs tabular-nums text-slate-400 dark:text-slate-500">
                #{index + 1}
              </span>
            )}
            {statusShown && (
              <>
                {!isSaved && <span aria-hidden>·</span>}
                <span className="inline-flex items-center gap-1.5 font-medium text-slate-700 dark:text-slate-300">
                  <span className={`w-1.5 h-1.5 rounded-full ${isRecruiting ? "bg-emerald-500" : "bg-slate-400 dark:bg-slate-500"}`} />
                  {trial.recruitment_status ? abbreviateStatus(trial.recruitment_status) : "Status unknown"}
                </span>
              </>
            )}
            {kicker.map(([key, node]) => (
              <span key={key} className="inline-flex items-center gap-x-1.5">
                <span aria-hidden>·</span>
                <span>{node}</span>
              </span>
            ))}
            {(asked || selected) && !isSaved && (
              <span className="ml-1 rounded-full bg-blue-100 dark:bg-blue-500/20 px-2 py-0.5 text-xs font-medium text-blue-700 dark:text-blue-300">
                {asked ? "Answering…" : "In chat"}
              </span>
            )}
          </p>
          <h3
            // Capped measure: on a wide card a one-line title is too long to scan, so it wraps instead.
            className={`max-w-[60ch] cursor-text text-base font-semibold leading-snug line-clamp-2 transition-colors ${isSaved ? "min-h-[2lh]" : ""} ${
              "text-slate-900 dark:text-white group-hover/card:text-blue-700 dark:group-hover/card:text-blue-300"
            }`}
          >
            {trial.title ?? "Untitled trial"}
          </h3>
          {/* Pinned to the bottom so its last line lines up with the action buttons; saved cards reserve both lines for equal heights. */}
          <p
            className={`mt-auto pt-2 max-w-[75ch] cursor-text text-sm leading-5 line-clamp-2 ${note ? "text-slate-400 dark:text-slate-500" : "text-slate-500 dark:text-slate-400"} ${
              isSaved ? "min-h-[calc(2lh+0.5rem)]" : ""
            }`}
          >
            {note ?? trialSummary(trial)}
          </p>
          {unmet.length > 0 && (
            <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[0.8125rem] font-medium text-red-600 dark:text-red-400">
              {unmet.map((i) => (
                <span key={i.key} title={i.text} className="inline-flex items-center gap-1">
                  <XIcon className="w-3.5 h-3.5" strokeWidth={2.75} />
                  {i.label} doesn&apos;t match
                </span>
              ))}
            </p>
          )}

          {/* No details sheet (bookmark snapshots): details expand in place. */}
          {!onOpenDetails && !isSaved && (
            <>
              <button
                type="button"
                className="mt-2 text-[0.8125rem] font-semibold text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors inline-flex items-center"
                onClick={(e) => {
                  e.stopPropagation();
                  setExpanded((v) => !v);
                }}
              >
                View details
                <ChevronDown className={`w-3.5 h-3.5 ml-0.5 transition-transform ${expanded ? "rotate-180" : ""}`} strokeWidth={2} />
              </button>
              <div className={`accordion-rows ${expanded ? "accordion-open" : "accordion-closed"}`}>
                <div>
                  <div className="mt-3 pt-3 border-t border-slate-200/70 dark:border-slate-700/70 text-sm text-slate-600 dark:text-slate-300 space-y-2">
                    {trial.eligibility_summary && <EligibilityText text={trial.eligibility_summary} />}
                    {trial.links?.length ? (
                      <div className="flex flex-col gap-1">
                        {trial.links.map((href) => (
                          <a
                            key={href}
                            href={buildTrackedUrl(href, { cta: "trial-card-link", trial_id: trial.id })}
                            target="_blank"
                            rel="noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline break-all"
                          >
                            <ExternalLink className="w-3 h-3 shrink-0" strokeWidth={2} />
                            {href}
                          </a>
                        ))}
                      </div>
                    ) : null}
                    {!trial.eligibility_summary && !trial.links?.length && (
                      <p className="text-slate-400 dark:text-slate-500">No additional details available.</p>
                    )}
                  </div>
                </div>
              </div>
            </>
          )}
        </div>

        {/* How far + actions. A right-hand column when the row is wide enough
            (right-aligned, so distances line up down the list; as wide as the
            action row needs), a single line below the text otherwise. */}
        <div className="shrink-0 flex items-end justify-between gap-3 @lg:flex-col @lg:items-end @lg:text-right @lg:min-w-[8.5rem]">
          <div className="min-w-0 max-w-full">
            {/* First line, level with the status line on the left, so it sits in the same place on every card. */}
            {savedLabel && <p className="text-[0.8125rem] text-slate-400 dark:text-slate-500">{savedLabel}</p>}
            {nearest?.distance_miles != null && (
              <>
                <p className="text-xl font-semibold leading-tight tabular-nums text-slate-900 dark:text-white">
                  {nearest.distance_miles}
                  <span className="ml-1 text-sm font-medium text-slate-500 dark:text-slate-400">mi</span>
                </p>
                <p className="text-xs text-slate-400 dark:text-slate-500">to nearest site</p>
              </>
            )}
            {place && <p className="text-[0.8125rem] text-slate-500 dark:text-slate-400 truncate">{place}</p>}
            {moreSites > 0 && (
              <p className="text-xs text-slate-400 dark:text-slate-500">
                +{moreSites} more {moreSites === 1 ? "site" : "sites"}
              </p>
            )}
          </div>
          {/* Ask, then the primary Contact last. Wide: nudged down so the buttons centre on the summary's last line rather than its bottom edge. */}
          <div className={`flex items-center gap-2 ${ACTION_ROW_CLS}`}>
            <div>
              <button
                type="button"
                aria-label="Ask TrialChat about this trial"
                aria-haspopup="menu"
                aria-expanded={askMenuOpen}
                className={`text-[0.8125rem] font-semibold transition-colors pl-2.5 pr-2 py-1.5 [@media(hover:none)]:py-2.5 rounded-full flex items-center gap-1.5 ${
                  // Selected stays tinted (with a ring) so Contact remains the card's only solid button.
                  asked || selected
                    ? "text-blue-700 dark:text-blue-200 bg-blue-100 hover:bg-blue-200/70 dark:bg-blue-500/25 dark:hover:bg-blue-500/35 ring-1 ring-inset ring-blue-300 dark:ring-blue-400/50"
                    : "text-blue-600 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300 bg-blue-50 hover:bg-blue-100 dark:bg-blue-500/10 dark:hover:bg-blue-500/20"
                }`}
                onClick={(e) => {
                  e.stopPropagation();
                  const r = e.currentTarget.getBoundingClientRect();
                  setAskMenu((current) =>
                    current
                      ? null
                      : {
                          right: window.innerWidth - r.right,
                          ...(r.top < 220 ? { top: r.bottom + 6 } : { bottom: window.innerHeight - r.top + 6 }),
                        }
                  );
                }}
              >
                <MessageCircle className="w-3.5 h-3.5" strokeWidth={2} />
                Ask
                <ChevronDown className={`w-3.5 h-3.5 opacity-70 transition-transform duration-150 ${askMenuOpen ? "rotate-180" : ""}`} strokeWidth={2} />
              </button>
              {askMenu && createPortal(
                <>
                  {/* Click-outside backdrop — stopPropagation on the menu itself
                      keeps clicks inside from also opening the row underneath. */}
                  <div
                    className="fixed inset-0 z-[60]"
                    onClick={(e) => {
                      e.stopPropagation();
                      setAskMenu(null);
                    }}
                  />
                  <div
                    onClick={(e) => e.stopPropagation()}
                    role="menu"
                    style={{ ...askMenu, transformOrigin: askMenu.top !== undefined ? "top right" : "bottom right" }}
                    className="fixed z-[60] w-56 text-left rounded-xl border border-slate-200/80 dark:border-slate-700/70 bg-white dark:bg-slate-900 shadow-lg shadow-slate-900/10 dark:shadow-black/40 py-1 animate-trial-menu-pop-in"
                  >
                    {/* Pins this trial as Chat context (the "Re: …" pill on the
                        composer) so the user can type their own question.
                        Omitted on the bookmarks page (no composer) and in
                        bookmark snapshots (pins only travel with an active
                        search, which scoped threads don't have). */}
                    {!isSaved && !isSnapshot && <>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setAskMenu(null);
                        onToggleSelect();
                      }}
                      role="menuitem"
                      className={MENU_ITEM_CLS}
                    >
                      {selected ? (
                        <MessageSquareX className="w-3.5 h-3.5 shrink-0 opacity-70" strokeWidth={2} />
                      ) : (
                        <MessageSquarePlus className="w-3.5 h-3.5 shrink-0 opacity-70" strokeWidth={2} />
                      )}
                      {selected ? "Remove from chat" : "Ask my own question"}
                    </button>
                    <div className="my-1 border-t border-slate-200/70 dark:border-slate-700/60" />
                    </>}
                    <p className="px-3 pt-1 pb-0.5 text-xs font-medium text-slate-400 dark:text-slate-500">Quick questions</p>
                    {locked && <p className="px-3 pb-1 text-xs text-slate-400 dark:text-slate-500">Available when the current reply finishes</p>}
                    <button type="button" disabled={locked} onClick={sendPresetQuestion("Give me a plain-language summary")} role="menuitem" className={MENU_ITEM_CLS}>
                      <FileText className="w-3.5 h-3.5 shrink-0 opacity-70" strokeWidth={2} />
                      Summarize this trial
                    </button>
                    <button type="button" disabled={locked} onClick={sendPresetQuestion("Explain the eligibility criteria in plain language")} role="menuitem" className={MENU_ITEM_CLS}>
                      <ClipboardList className="w-3.5 h-3.5 shrink-0 opacity-70" strokeWidth={2} />
                      Explain eligibility
                    </button>
                  </div>
                </>,
                document.body
              )}
            </div>
            <ContactSiteButton trial={trial} variant="card" sourceThreadId={sourceThreadId} sourceSearchId={sourceSearchId} />
          </div>
        </div>
      </div>
    </div>
  );
}

// Save corner motion — tune here.
/** Saving: the bookmark fills from the bottom up. */
const SAVE_FILL = "280ms cubic-bezier(0.23, 1, 0.32, 1)";
/** Unsaving: it drains faster than it fills. */
const SAVE_DRAIN = "150ms cubic-bezier(0.23, 1, 0.32, 1)";

/**
 * The cards' Save control: a 32px quarter-circle tab in the card's top-right
 * corner. Its outer corner inherits the card's own radius (through the
 * wrapper), so it always tucks inside the border whatever the theme's radius
 * is; the inner arc is an explicit 32px because `rounded-bl-full` would
 * scale the outer corner away.
 * - Saved: always there — a blue-tinted corner with the filled bookmark, so
 *   saved trials read at a glance down the list.
 * - Unsaved: appears from the corner when the card is hovered or the tab is
 *   focused (a quick fade + slight grow, since it plays on every card the
 *   pointer crosses); pointing at the tab previews the saved blue. Touch has
 *   no hover, so there it is always shown, with a 40px hit area.
 * - Press: shrinks toward the corner.
 * Reduced motion: fades only.
 */
const saveCornerClass = (saved: boolean) =>
  `relative block h-8 w-8 origin-top-right rounded-tr-[inherit] rounded-bl-[32px] transition-[opacity,scale,background-color,color]! ease-[cubic-bezier(0.23,1,0.32,1)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500/50 [@media(hover:none)]:before:absolute [@media(hover:none)]:before:top-0 [@media(hover:none)]:before:right-0 [@media(hover:none)]:before:-bottom-2 [@media(hover:none)]:before:-left-2 [@media(hover:none)]:before:content-[''] ${
    saved
      ? "bg-blue-100 dark:bg-blue-500/25 text-blue-600 dark:text-blue-400"
      : // `disabled:` (saved state still loading): stay hidden rather than flash at the button's disabled opacity.
        "bg-slate-100 dark:bg-slate-800 text-slate-400 dark:text-slate-500 hover:bg-blue-50 dark:hover:bg-blue-500/15 hover:text-blue-600 dark:hover:text-blue-400 opacity-0 scale-90 group-hover/card:opacity-100 group-hover/card:scale-100 focus-visible:opacity-100 focus-visible:scale-100 [@media(hover:none)]:opacity-100 [@media(hover:none)]:scale-100 disabled:opacity-0! motion-reduce:scale-100"
  }`;

/**
 * The bookmark inside the Save corner, centred on the quarter-circle's
 * visual centre. Saving fills it from the bottom up; unsaving drains it
 * faster. Only a toggle made after the saved state has loaded animates, so
 * cards that are already saved don't all fill in on page load. The fill is
 * a transition (not keyframes), so rapid toggles reverse from where they
 * are. Reduced motion: a plain crossfade.
 */
function SaveCornerIcon({ saved, ready }: { saved: boolean; ready: boolean }) {
  const reduceMotion = useReducedMotion();
  // Derived from the previous render: was this change a toggle the user just made?
  const [seen, setSeen] = useState({ saved, ready, animate: false });
  if (seen.saved !== saved || seen.ready !== ready) {
    setSeen({ saved, ready, animate: seen.ready && ready && seen.saved !== saved });
  }
  const fillStyle: CSSProperties = reduceMotion
    ? { opacity: saved ? 1 : 0, transition: seen.animate ? "opacity 150ms ease" : "none" }
    : {
        clipPath: saved ? "inset(0 0 0 0)" : "inset(100% 0 0 0)",
        transition: seen.animate ? `clip-path ${saved ? SAVE_FILL : SAVE_DRAIN}` : "none",
      };
  return (
    <span aria-hidden className="absolute right-[5px] top-[5px] block h-4 w-4">
      <Bookmark className="absolute inset-0 h-4 w-4" strokeWidth={2} />
      <Bookmark className="absolute inset-0 h-4 w-4" strokeWidth={2} fill="currentColor" style={fillStyle} />
    </span>
  );
}

/**
 * Loading placeholder with the same box (border, radius, padding) and the
 * same narrow/wide `@lg` layout as TrialCard — kicker line, two-line title,
 * two-line summary on the left; distance + place + action pill on the right —
 * so swapping in real cards doesn't shift the list.
 */
export function TrialCardSkeleton() {
  const bar = "rounded-md bg-slate-100 dark:bg-slate-800/70";
  return (
    <div
      aria-hidden
      className="@container rounded-2xl border border-slate-200/80 dark:border-slate-700/70 bg-white dark:bg-slate-900 p-5 animate-pulse motion-reduce:animate-none"
    >
      <div className="flex flex-col gap-3 @lg:flex-row @lg:gap-5">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-2">
            <div className={`${bar} h-3 w-6`} />
            <div className={`${bar} h-3 w-20`} />
            <div className={`${bar} h-3 w-14`} />
          </div>
          <div className={`${bar} h-4 w-full`} />
          <div className={`${bar} h-4 w-3/4 mt-2`} />
          <div className={`${bar} h-3.5 w-full mt-2.5`} />
          <div className={`${bar} h-3.5 w-2/3 mt-1.5`} />
        </div>
        <div className="shrink-0 flex items-end justify-between gap-3 @lg:min-w-[8.5rem] @lg:flex-col @lg:items-end">
          <div className="flex flex-col gap-1.5 @lg:items-end">
            <div className={`${bar} h-6 w-14`} />
            <div className={`${bar} h-3 w-24`} />
          </div>
          <div className={`${bar} h-8 w-48 rounded-full`} />
        </div>
      </div>
    </div>
  );
}

/** A stack of TrialCardSkeletons, spaced like the real results list. */
export function TrialListSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="flex flex-col gap-3">
      {Array.from({ length: count }, (_, i) => (
        <TrialCardSkeleton key={i} />
      ))}
    </div>
  );
}
