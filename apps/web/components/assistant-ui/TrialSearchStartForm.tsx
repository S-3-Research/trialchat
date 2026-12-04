"use client";

import { useEffect, useId, useRef, useState, type ComponentPropsWithoutRef, type FocusEvent, type KeyboardEvent, type ReactNode } from "react";
import { useAui } from "@assistant-ui/react";
import { ArrowRight, ChevronDown, X } from "lucide-react";
import { useTrialSearch } from "@/contexts/TrialSearchContext";
import type { TrialSearchCriteria, TrialSearchSort } from "@/lib/types/trialSearch";
import { US_STATES, toStateCode } from "@/lib/usLocations";
import { readMatchProfile } from "@/lib/matchProfile";
import { routedMessage } from "@/lib/agentRoute";
import { criteriaToSearchArgs } from "./TrialSearchChatBridge";
import { BarScrollIndicator } from "@/components/ui/BarScrollIndicator";
import { DockChatButton } from "@/components/MobileDock";
import { ASK_RAISED_SHADOW, ASK_ROW_CLASS, GlassDock } from "./AskInput";
import { DOCK_PADDING_Y, PANEL_BLEED_INSET_X, PANEL_PADDING_X, scrollEdgeBorder } from "./TrialPanelShell";
import { useScrolledPast } from "@/hooks/useScrolledPast";
import { GlossaryTerm } from "@/components/ui/GlossaryTerm";
import { interventionEntry } from "@/lib/glossary";

/**
 * Inline "start a search" form shown in the Trial Panel's empty state —
 * i.e. when `search.status === "idle"` (a brand-new thread that hasn't
 * searched yet, NOT "a search ran and found zero results"; see
 * EmptyState in TrialPanel.tsx for that other case).
 *
 * This is the same field set as TrialSearchModal's "new search" mode,
 * pulled out of the modal and laid out directly in the panel per the
 * "trial panel is now the primary, structured way to search" direction —
 * but unlike the Panel's other structured actions (which call the
 * trial-search API directly), submitting this form deliberately goes
 * through Chat: it appends one natural-language message summarizing every
 * filled-in filter (the chat record, which also creates/advances the
 * thread) together with the structured criteria as a "panel_search" route
 * hint. The agent runs `trial_search` with those criteria directly — no
 * LLM call — and the result populates this same Panel the normal way (via
 * TrialSearchChatBridge).
 */

const INTERVENTION_TYPE_OPTIONS = [
    { value: "drug", label: "Drug" },
    { value: "device", label: "Device" },
    { value: "biological/vaccine", label: "Biological / Vaccine" },
    { value: "procedure/surgery", label: "Procedure / Surgery" },
    { value: "radiation", label: "Radiation" },
    { value: "behavioral", label: "Behavioral" },
    { value: "genetic", label: "Genetic" },
    { value: "dietary_supplement", label: "Dietary Supplement" },
    { value: "combination_product", label: "Combination Product" },
    { value: "diagnostic_test", label: "Diagnostic Test" },
    { value: "other", label: "Other" },
] as const;
const SEX_OPTIONS = [
    { value: "all", label: "Any" },
    { value: "male", label: "Male" },
    { value: "female", label: "Female" },
] as const;
const RECRUITING_OPTIONS = [
    { value: "all", label: "All trials" },
    { value: "recruiting", label: "Recruiting only" },
] as const;
const AGE_MIN = 0;
const AGE_MAX = 120;
const CONDITION_PRESETS = ["Alzheimer's disease", "Mild cognitive impairment"] as const;
const RADIUS_OPTIONS = [25, 50, 100, 200] as const;

// Every field title sits in an identical 24px row (tall enough for the Age
// mode toggle) with the same 6px gap to its control, so spacing is uniform.
const LABEL_TEXT_CLS = "text-sm font-medium text-slate-700 dark:text-slate-200";
const LABEL_ROW_CLS = "flex items-center justify-between h-6 mb-1.5";
const LABEL_CLS = `${LABEL_ROW_CLS} ${LABEL_TEXT_CLS}`;
const FIELD_CLS = "w-full rounded-xl border border-transparent bg-blue-50 dark:bg-blue-500/15 px-4 py-2 text-base pointer-fine:text-[15px] leading-normal text-slate-800 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none focus:border-blue-400 dark:focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 dark:focus:ring-blue-500/30 transition-all";
// Native arrow replaced by <Select>'s own chevron so its right inset matches the text inset.
const SELECT_CLS = FIELD_CLS.replace("px-4", "appearance-none cursor-pointer pl-4 pr-10");

// Fields that raise the on-screen keyboard (selects/checkboxes/sliders don't).
function Select({ className, ...props }: ComponentPropsWithoutRef<"select">) {
    return (
        <div className="relative">
            <select className={`${SELECT_CLS} ${className ?? ""}`} {...props} />
            <ChevronDown aria-hidden className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500 dark:text-slate-400" strokeWidth={2} />
        </div>
    );
}

/** A field title, with a dot when (refining) the field differs from the current search. */
function Label({ htmlFor, id, changed, children, aside }: { htmlFor?: string; id?: string; changed?: boolean; children: ReactNode; aside?: ReactNode }) {
    return (
        <div className={LABEL_ROW_CLS}>
            <label htmlFor={htmlFor} id={id} className={`${LABEL_TEXT_CLS} inline-flex items-center gap-1.5`}>
                {children}
                {changed && (
                    <>
                        <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-blue-500" />
                        <span className="sr-only">(changed)</span>
                    </>
                )}
            </label>
            {aside}
        </div>
    );
}

/** Related fields under one small heading, set apart from the next group. */
function Group({ title, children }: { title: string; children: ReactNode }) {
    return (
        <section className="flex flex-col gap-4 border-t border-slate-200/70 dark:border-slate-700/60 pt-5">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">{title}</h3>
            {children}
        </section>
    );
}

/**
 * One-of-several choice (a radio group) as a segmented control, the height
 * of a text field. The white "selected" pill slides to the chosen option
 * (a transform, so it retargets mid-slide on quick taps); no slide under
 * reduced motion.
 */
function Segmented<T extends string>({ labelledBy, value, options, onChange }: {
    labelledBy: string;
    value: T;
    options: readonly { value: T; label: string }[];
    onChange: (value: T) => void;
}) {
    const index = Math.max(0, options.findIndex((o) => o.value === value));
    const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
        if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
        e.preventDefault();
        const next = options[(index + (e.key === "ArrowRight" ? 1 : options.length - 1)) % options.length];
        onChange(next.value);
        (e.currentTarget.querySelectorAll<HTMLButtonElement>("[role=radio]")[options.indexOf(next)])?.focus();
    };
    // Options share the track equally (grid auto-cols-fr, 4px gaps), so the pill moves by whole slots.
    const GAP_PX = 4;
    return (
        <div role="radiogroup" aria-labelledby={labelledBy} onKeyDown={onKeyDown} className="relative grid grid-flow-col auto-cols-fr gap-1 rounded-xl bg-blue-50 dark:bg-blue-500/15 p-1">
            <span
                aria-hidden
                className="pointer-events-none absolute inset-y-1 left-1 rounded-lg bg-white dark:bg-slate-900 shadow-sm ring-1 ring-blue-200 dark:ring-blue-500/40 transition-transform duration-200 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none"
                style={{
                    width: `calc((100% - 8px - ${(options.length - 1) * GAP_PX}px) / ${options.length})`,
                    transform: `translateX(calc(${index} * (100% + ${GAP_PX}px)))`,
                }}
            />
            {options.map((o) => {
                const on = o.value === value;
                return (
                    <button
                        key={o.value}
                        type="button"
                        role="radio"
                        aria-checked={on}
                        tabIndex={on ? 0 : -1}
                        onClick={() => onChange(o.value)}
                        className={`relative h-[34px] rounded-lg px-2 text-[15px] font-medium transition-colors duration-200 ${on
                            ? "text-blue-700 dark:text-blue-300"
                            : "text-slate-600 dark:text-slate-300 hover:text-blue-600 dark:hover:text-blue-400"
                            }`}
                    >
                        {o.label}
                    </button>
                );
            })}
        </div>
    );
}

// The composer's pill (see ASK_PILL_CLASS): 56px, white, hairline, raised shadow.
const ACTION_BAR_CLS = `flex h-14 min-w-0 flex-1 items-center gap-1.5 rounded-[26px] border border-slate-200/80 dark:border-slate-700/70 bg-white dark:bg-slate-900 pl-5 pr-2.5 ${ASK_RAISED_SHADOW}`;
// The composer's Send, widened to a labelled pill.
const BAR_PRIMARY_CLS =
    "shrink-0 inline-flex h-9 items-center gap-1.5 rounded-full bg-gradient-to-b from-blue-500 to-blue-600 px-4 text-sm font-semibold text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.28),0_2px_6px_-1px_rgb(37_99_235/0.45)] hover:to-blue-700 active:scale-[0.96] transition-transform duration-100 disabled:from-slate-100 disabled:to-slate-100 disabled:text-slate-400 disabled:shadow-none disabled:cursor-not-allowed disabled:active:scale-100 dark:disabled:from-slate-800 dark:disabled:to-slate-800 dark:disabled:text-slate-500";
const BAR_GHOST_CLS =
    "shrink-0 inline-flex h-9 items-center rounded-full px-3.5 text-sm font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 active:scale-[0.96] transition-[transform,background-color] duration-100";

type ParsedLocation = { city?: string; state?: string; zipcode?: string };

/** One location field: a ZIP, a state, "City, ST" / "City, State", or a city. */
function parseLocation(text: string): ParsedLocation {
    const t = text.trim();
    if (!t) return {};
    if (/^\d{5}$/.test(t)) return { zipcode: t };
    const whole = toStateCode(t);
    if (whole) return { state: whole };
    const comma = t.lastIndexOf(",");
    if (comma > 0) {
        const code = toStateCode(t.slice(comma + 1));
        if (code) return { city: t.slice(0, comma).trim(), state: code };
    }
    return { city: t };
}

function formatLocation(c: { city?: string; state?: string; zipcode?: string }): string {
    if (c.zipcode) return c.zipcode;
    const code = toStateCode(c.state) ?? c.state;
    if (c.city) return [c.city, code].filter(Boolean).join(", ");
    return code ? (US_STATES.find((s) => s.code === code)?.name ?? code) : "";
}

/** How the field was read, in words — so a typed ZIP or "Portland" can be checked before searching. */
function describeLocation(l: ParsedLocation): string | undefined {
    const stateName = l.state ? (US_STATES.find((s) => s.code === l.state)?.name ?? l.state) : undefined;
    if (l.zipcode) return `Near ZIP code ${l.zipcode}`;
    if (l.city && stateName) return `Near ${l.city}, ${stateName}`;
    if (l.city) return `Near ${l.city} — add a state (e.g. "${l.city}, MA") to be precise`;
    if (stateName) return `Anywhere in ${stateName}`;
    return undefined;
}

const CITY_SUGGESTIONS = US_STATES.flatMap((s) => s.cities.map((c) => `${c}, ${s.code}`));

const TYPING_FIELD_SELECTOR = 'input:not([type="checkbox"]):not([type="radio"]):not([type="range"]), textarea';
// Must match the `typing` custom variant in globals.css.
const PHONE_TYPING_QUERY = "(width < 48rem) and (pointer: coarse)";

function isTypingField(el: EventTarget | null): el is HTMLInputElement | HTMLTextAreaElement {
    return el instanceof HTMLElement && el.matches(TYPING_FIELD_SELECTOR);
}

/** Builds one natural-language sentence summarizing whichever filters were filled in — the shortest path to "send the full filter content to chat". */
function buildTrialSearchMessage(criteria: TrialSearchCriteria, sort: TrialSearchSort): string {
    const parts: string[] = [];
    if (criteria.conditions?.length) parts.push(`for ${criteria.conditions.join(", ")}`);
    const loc = [criteria.city, criteria.state, criteria.zipcode].filter(Boolean).join(", ");
    if (loc) parts.push(criteria.pref_distance ? `within ${criteria.pref_distance} miles of ${loc}` : `near ${loc}`);
    if (criteria.sex && criteria.sex !== "all") parts.push(`for a ${criteria.sex} patient`);
    if (criteria.age !== undefined) parts.push(`age ${criteria.age}`);
    else if (criteria.min_age !== undefined || criteria.max_age !== undefined) {
        parts.push(`ages ${criteria.min_age ?? AGE_MIN}\u2013${criteria.max_age ?? AGE_MAX}`);
    }
    if (criteria.recruitingStatus === "recruiting") parts.push("that are currently recruiting");
    else if (criteria.recruitingStatus === "not_recruiting") parts.push("that are not yet recruiting or enroll by invitation");
    if (criteria.intervention_types?.length) parts.push(`with intervention type ${criteria.intervention_types.join(" or ")}`);
    const sortSuffix = sort === "distance" ? ", sorted by distance" : "";
    return parts.length
        ? `Find clinical trials ${parts.join(", ")}${sortSuffix}.`
        : "Find clinical trials matching my criteria.";
}

export function TrialSearchStartForm({
    mode = "new",
    initialCriteria,
    initialSort,
    onSubmitted,
    onCancel,
}: {
    mode?: "new" | "refine";
    initialCriteria?: TrialSearchCriteria;
    /** Kept as-is: there's no sort control (not supported by the search backend yet). */
    initialSort?: TrialSearchSort;
    onSubmitted?: () => void;
    /** Refine mode: leave without applying (a Cancel beside Apply). */
    onCancel?: () => void;
}) {
    const aui = useAui();
    const { updateTrialSearch } = useTrialSearch();
    const c = initialCriteria ?? {};
    // New searches start with the site's core condition pre-filled (same
    // default as the home-page Match modal), so the form is ready to submit.
    const [conditions, setConditions] = useState<string[]>(
        c.conditions?.length ? c.conditions : mode === "new" ? [CONDITION_PRESETS[0]] : []
    );
    const [conditionDraft, setConditionDraft] = useState("");
    const [location, setLocation] = useState(formatLocation(c));
    const [radius, setRadius] = useState(c.pref_distance !== undefined ? String(c.pref_distance) : "");
    const [sex, setSex] = useState<NonNullable<TrialSearchCriteria["sex"]>>(c.sex ?? "all");
    const [ageMode, setAgeMode] = useState<"range" | "exact">(
        c.age === undefined && (c.min_age !== undefined || c.max_age !== undefined) ? "range" : "exact"
    );
    const [exactAge, setExactAge] = useState(c.age !== undefined ? String(c.age) : "");
    const [minAge, setMinAge] = useState(c.min_age ?? AGE_MIN);
    const [maxAge, setMaxAge] = useState(c.max_age ?? AGE_MAX);
    const [recruiting, setRecruiting] = useState<"all" | "recruiting">(c.recruitingStatus === "recruiting" ? "recruiting" : "all");
    const [interventionTypes, setInterventionTypes] = useState<string[]>(c.intervention_types ?? []);
    const sort = initialSort ?? "relevance";

    // New searches pre-fill age / sex / ZIP from the profile saved by the
    // home-page Match modal. Read after mount (localStorage isn't available
    // during SSR), and only for fields the caller didn't already provide.
    useEffect(() => {
        if (mode !== "new") return;
        const profile = readMatchProfile();
        if (!profile) return;
        if (c.age === undefined && c.min_age === undefined && c.max_age === undefined && /^\d+$/.test(profile.age?.trim() ?? "")) {
            setAgeMode("exact");
            setExactAge(profile.age.trim());
        }
        if (!c.sex && (profile.gender === "male" || profile.gender === "female")) setSex(profile.gender);
        const zip = profile.zipcode?.trim().slice(0, 5);
        if (!c.city && !c.state && !c.zipcode && zip && /^\d{5}$/.test(zip)) setLocation(zip);
        // eslint-disable-next-line react-hooks/exhaustive-deps -- one-time pre-fill on mount
    }, []);

    const ids = useId();
    const fieldId = (name: string) => `${ids}-${name}`;

    // Conditions: chips for what's in the search, a box to add more (Enter or comma).
    const hasCondition = (name: string) => conditions.some((x) => x.toLowerCase() === name.toLowerCase());
    const addConditions = (names: string[]) =>
        setConditions((prev) => {
            const next = [...prev];
            for (const raw of names) {
                const name = raw.trim();
                if (name && !next.some((x) => x.toLowerCase() === name.toLowerCase())) next.push(name);
            }
            return next;
        });
    const removeCondition = (name: string) => setConditions((prev) => prev.filter((x) => x !== name));
    const commitDraft = () => {
        if (!conditionDraft.trim()) return;
        addConditions([conditionDraft]);
        setConditionDraft("");
    };
    const relatedConditions = CONDITION_PRESETS.filter((p) => !hasCondition(p));
    const conditionInputRef = useRef<HTMLInputElement>(null);

    const toggleInterventionType = (v: string) =>
        setInterventionTypes((prev) => (prev.includes(v) ? prev.filter((x) => x !== v) : [...prev, v]));

    const handleMinAgeChange = (value: number) => setMinAge(Math.min(value, maxAge));
    const handleMaxAgeChange = (value: number) => setMaxAge(Math.max(value, minAge));

    const parsedLocation = parseLocation(location);
    const locationHint = describeLocation(parsedLocation);
    // A typed-but-not-yet-added condition still counts.
    const allConditions = conditionDraft.trim() && !hasCondition(conditionDraft) ? [...conditions, conditionDraft.trim()] : conditions;
    const criteria: TrialSearchCriteria = {
        conditions: allConditions.length ? allConditions : undefined,
        city: parsedLocation.city,
        zipcode: parsedLocation.zipcode,
        state: parsedLocation.state,
        pref_distance: radius && location.trim() ? Number(radius) : undefined,
        sex,
        age: ageMode === "exact" && exactAge ? Number(exactAge) : undefined,
        min_age: ageMode === "range" && (minAge > AGE_MIN || maxAge < AGE_MAX) ? minAge : undefined,
        max_age: ageMode === "range" && (minAge > AGE_MIN || maxAge < AGE_MAX) ? maxAge : undefined,
        recruitingStatus: recruiting,
        intervention_types: interventionTypes.length ? interventionTypes : undefined,
    };

    // Refining: which fields differ from the search being edited.
    const norm = (v: string[] | undefined) => (v ?? []).map((x) => x.toLowerCase()).sort().join("|");
    const ageKey = (x: TrialSearchCriteria) => (x.age !== undefined ? `=${x.age}` : x.min_age !== undefined || x.max_age !== undefined ? `${x.min_age ?? AGE_MIN}-${x.max_age ?? AGE_MAX}` : "");
    const changed = mode === "refine" ? {
        conditions: norm(criteria.conditions) !== norm(c.conditions),
        location: formatLocation(criteria).toLowerCase() !== formatLocation(c).toLowerCase(),
        radius: (criteria.pref_distance ?? "") !== (c.pref_distance ?? ""),
        sex: (criteria.sex ?? "all") !== (c.sex ?? "all"),
        age: ageKey(criteria) !== ageKey(c),
        recruiting: recruiting !== (c.recruitingStatus === "recruiting" ? "recruiting" : "all"),
        interventions: norm(criteria.intervention_types) !== norm(c.intervention_types),
    } : undefined;
    const changeCount = changed ? Object.values(changed).filter(Boolean).length : 0;

    // A new search needs a condition; location is optional (the API then
    // searches nationwide). Refining needs something to have changed.
    const canSubmit = mode === "refine" ? changeCount > 0 : allConditions.length > 0;
    const requiredMark = mode === "new" ? (
        <span aria-hidden="true" className="ml-0.5 text-blue-600 dark:text-blue-400">*</span>
    ) : null;

    // "Alzheimer's disease · Boston, MA · +2 filters": what Find trials will search for.
    const extraFilters =
        (criteria.sex && criteria.sex !== "all" ? 1 : 0) +
        (criteria.age !== undefined || criteria.min_age !== undefined ? 1 : 0) +
        (recruiting === "recruiting" ? 1 : 0) +
        (interventionTypes.length ? 1 : 0);
    const searchSummary = [
        allConditions.join(", "),
        formatLocation(criteria) && `${formatLocation(criteria)}${criteria.pref_distance ? ` (${criteria.pref_distance} mi)` : ""}`,
        extraFilters && `+${extraFilters} ${extraFilters === 1 ? "filter" : "filters"}`,
    ].filter(Boolean).join(" · ");

    const handleSubmit = () => {
        if (!canSubmit) return;
        if (mode === "refine") {
            // Edit-filters re-uses this same form, but — like every other
            // structured Panel action — patches the existing search directly
            // via the controller instead of routing through Chat/the LLM.
            updateTrialSearch(criteria, "panel", sort);
        } else {
            // Structured criteria → straight to `trial_search` with no LLM
            // (agent's "panel_search" route); the readable message is the
            // chat record. Ingested into the Panel via TrialSearchChatBridge.
            aui.thread.append(routedMessage(buildTrialSearchMessage(criteria, sort), "panel_search", { search_args: criteriaToSearchArgs(criteria) }));
        }
        onSubmitted?.();
    };

    const rootRef = useRef<HTMLDivElement>(null);
    const scrollRef = useRef<HTMLDivElement>(null);
    const scrolledUnder = useScrolledPast(scrollRef);
    const pinTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

    useEffect(() => () => {
        if (pinTimerRef.current) clearTimeout(pinTimerRef.current);
        delete document.documentElement.dataset.formTyping;
    }, []);

    // Phone keyboards leave little room, so while a text field is focused the
    // surrounding chrome collapses (`typing:` variant) and the field, with its
    // label, is scrolled to the top of the form's own scroll area.
    const pinFieldToTop = (input: HTMLElement) => {
        const scroller = scrollRef.current;
        if (!scroller) return;
        let field: HTMLElement = input;
        while (field.parentElement && field.parentElement !== scroller && !field.querySelector("label")) {
            field = field.parentElement;
        }
        const pin = (behavior: ScrollBehavior) => {
            if (document.activeElement !== input) return;
            const top = field.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop - 8;
            scroller.scrollTo({ top, behavior });
        };
        requestAnimationFrame(() => pin("auto"));
        // Again once the keyboard has finished animating in and the viewport settled.
        if (pinTimerRef.current) clearTimeout(pinTimerRef.current);
        pinTimerRef.current = setTimeout(() => pin("smooth"), 350);
    };

    const handleFocus = (e: FocusEvent<HTMLDivElement>) => {
        if (!isTypingField(e.target)) return;
        document.documentElement.dataset.formTyping = "";
        if (window.matchMedia(PHONE_TYPING_QUERY).matches) pinFieldToTop(e.target);
    };

    const handleBlur = (e: FocusEvent<HTMLDivElement>) => {
        // Moving straight to another text field keeps the keyboard up — don't flash the chrome back in.
        if (isTypingField(e.relatedTarget) && rootRef.current?.contains(e.relatedTarget)) return;
        delete document.documentElement.dataset.formTyping;
    };

    // Phone keyboard "Next" key: advance to the following text field, or close the keyboard after the last one.
    const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
        if (e.key !== "Enter" || e.nativeEvent.isComposing || !(e.target instanceof HTMLInputElement) || !isTypingField(e.target)) return;
        if (!window.matchMedia(PHONE_TYPING_QUERY).matches) return;
        e.preventDefault();
        const fields = Array.from(rootRef.current?.querySelectorAll<HTMLElement>(TYPING_FIELD_SELECTOR) ?? []);
        const next = fields[fields.indexOf(e.target) + 1];
        if (next) next.focus();
        else e.target.blur();
    };

    return (
        // `h-full` needs a parent with a *definite* height (TrialPanel.tsx
        // gives both call sites an `h-full` wrapper); otherwise the CTA
        // footer stops being pinned and scrolls away with the form.
        <div ref={rootRef} onFocus={handleFocus} onBlur={handleBlur} onKeyDown={handleKeyDown} className="relative h-full flex flex-col">
            <div className="relative flex-1 min-h-0">
                <div ref={scrollRef} className="absolute inset-y-0 -inset-x-2 overflow-y-auto bar-scroll px-2 pt-2" style={{ paddingBottom: "calc(var(--dock-h, 0px) + 0.5rem)" }}>
                {/* Rows below reflow on the form's own width (container queries), not the viewport's —
                    the panel can be narrow on a wide screen (dual layout, resized chat). */}
                <div className="@container flex flex-col gap-5 pb-2">

            <div>
                <Label htmlFor={fieldId("condition")} changed={changed?.conditions}>Condition(s){requiredMark}</Label>
                {/* In the search: solid chips with ×. Typing adds one per Enter or comma. */}
                <div
                    onClick={() => conditionInputRef.current?.focus()}
                    className="flex min-h-[42px] cursor-text flex-wrap items-center gap-1.5 rounded-xl border border-transparent bg-blue-50 dark:bg-blue-500/15 px-1.5 py-1 focus-within:border-blue-400 dark:focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/20 dark:focus-within:ring-blue-500/30 transition-all"
                >
                    {conditions.map((name) => (
                        <span key={name} className="inline-flex items-center gap-1 rounded-full bg-blue-600 py-1 pl-3 pr-1 text-sm font-medium text-white">
                            {name}
                            <button
                                type="button"
                                aria-label={`Remove ${name}`}
                                onClick={(e) => {
                                    e.stopPropagation();
                                    removeCondition(name);
                                }}
                                className="rounded-full p-0.5 hover:bg-white/20"
                            >
                                <X className="h-3.5 w-3.5" strokeWidth={2.5} />
                            </button>
                        </span>
                    ))}
                    <input
                        ref={conditionInputRef}
                        id={fieldId("condition")}
                        type="text"
                        value={conditionDraft}
                        onChange={(e) => {
                            const parts = e.target.value.split(",");
                            if (parts.length > 1) {
                                addConditions(parts.slice(0, -1));
                                setConditionDraft(parts[parts.length - 1].trimStart());
                            } else setConditionDraft(e.target.value);
                        }}
                        onKeyDown={(e) => {
                            if (e.key === "Enter" && conditionDraft.trim() && !e.nativeEvent.isComposing) {
                                e.preventDefault();
                                e.stopPropagation();
                                commitDraft();
                            } else if (e.key === "Backspace" && !conditionDraft && conditions.length) {
                                removeCondition(conditions[conditions.length - 1]);
                            }
                        }}
                        onBlur={commitDraft}
                        placeholder={conditions.length ? "Add another…" : "e.g. Alzheimer's disease"}
                        enterKeyHint="next"
                        className="min-w-[10rem] flex-1 bg-transparent px-2 py-1 text-base pointer-fine:text-[15px] text-slate-800 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none"
                    />
                </div>
                {relatedConditions.length > 0 && (
                    <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <span className="mr-0.5 text-[13px] text-slate-500 dark:text-slate-400">Related:</span>
                        {relatedConditions.map((name) => (
                            <button
                                key={name}
                                type="button"
                                onClick={() => addConditions([name])}
                                className="rounded-full border border-dashed border-slate-300 dark:border-slate-600 px-2.5 py-1 text-[13px] font-medium text-slate-600 dark:text-slate-300 hover:border-blue-400 hover:text-blue-600 dark:hover:border-blue-500 dark:hover:text-blue-400 transition-colors"
                            >
                                + {name}
                            </button>
                        ))}
                    </div>
                )}
            </div>

            <Group title="About the patient">
            <div className="grid grid-cols-1 @[38rem]:grid-cols-2 gap-x-3 gap-y-4">
            <div>
                <Label id={fieldId("sex")} changed={changed?.sex}>Sex</Label>
                <Segmented labelledBy={fieldId("sex")} value={sex} options={SEX_OPTIONS} onChange={setSex} />
            </div>

            <div>
                <Label
                    htmlFor={ageMode === "exact" ? fieldId("age") : undefined}
                    changed={changed?.age}
                    aside={
                    <div className="flex rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden text-[11px] font-semibold">
                        <button
                            type="button"
                            aria-pressed={ageMode === "exact"}
                            onClick={() => setAgeMode("exact")}
                            className={`px-2.5 py-1 transition-colors ${ageMode === "exact"
                                ? "bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400"
                                : "bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400"
                                }`}
                        >
                            Exact
                        </button>
                        <button
                            type="button"
                            aria-pressed={ageMode === "range"}
                            onClick={() => setAgeMode("range")}
                            className={`px-2.5 py-1 transition-colors border-l border-slate-200 dark:border-slate-700 ${ageMode === "range"
                                ? "bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400"
                                : "bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400"
                                }`}
                        >
                            Range
                        </button>
                    </div>
                    }
                >
                    Age
                </Label>

                {ageMode === "exact" ? (
                    <input
                        id={fieldId("age")}
                        type="number"
                        inputMode="numeric"
                        enterKeyHint="next"
                        min={AGE_MIN}
                        max={AGE_MAX}
                        value={exactAge}
                        onChange={(e) => setExactAge(e.target.value)}
                        placeholder="e.g. 65"
                        className={FIELD_CLS}
                    />
                ) : (
                    // Single row (min · slider · max) with the same border/padding
                    // as the exact input, so switching modes keeps the height.
                    <div className="flex items-center gap-3 rounded-xl border border-transparent bg-blue-50 dark:bg-blue-500/15 px-4 py-2 text-base pointer-fine:text-[15px] leading-normal text-slate-800 dark:text-slate-100 tabular-nums">
                        <span className="shrink-0 w-7 text-right">{minAge}</span>
                        <div className="dual-range-slider flex-1">
                            <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-1 rounded-full bg-slate-200 dark:bg-slate-700" />
                            <div
                                className="absolute top-1/2 -translate-y-1/2 h-1 rounded-full bg-blue-500"
                                style={{
                                    left: `${((minAge - AGE_MIN) / (AGE_MAX - AGE_MIN)) * 100}%`,
                                    right: `${100 - ((maxAge - AGE_MIN) / (AGE_MAX - AGE_MIN)) * 100}%`,
                                }}
                            />
                            <input
                                type="range"
                                min={AGE_MIN}
                                max={AGE_MAX}
                                value={minAge}
                                onChange={(e) => handleMinAgeChange(Number(e.target.value))}
                                aria-label="Minimum age"
                            />
                            <input
                                type="range"
                                min={AGE_MIN}
                                max={AGE_MAX}
                                value={maxAge}
                                onChange={(e) => handleMaxAgeChange(Number(e.target.value))}
                                aria-label="Maximum age"
                            />
                        </div>
                        <span className="shrink-0 w-16">{maxAge >= AGE_MAX ? `${AGE_MAX}+` : maxAge} yrs</span>
                    </div>
                )}
            </div>
            </div>
            </Group>

            <Group title="Location">
            <div className="grid grid-cols-[minmax(0,1fr)_9.5rem] gap-3">
                <div>
                    <Label htmlFor={fieldId("location")} changed={changed?.location}>City, state or ZIP</Label>
                    <input
                        id={fieldId("location")}
                        type="text"
                        list={fieldId("cities")}
                        autoComplete="postal-code"
                        enterKeyHint="done"
                        value={location}
                        onChange={(e) => setLocation(e.target.value)}
                        placeholder="e.g. Boston, MA or 92130"
                        // Suggestions only: hide the datalist's dropdown arrow so it doesn't read as a select.
                        className={`${FIELD_CLS} [&::-webkit-calendar-picker-indicator]:hidden`}
                    />
                    <datalist id={fieldId("cities")}>
                        {CITY_SUGGESTIONS.map((name) => <option key={name} value={name} />)}
                    </datalist>
                </div>
                <div>
                    <Label htmlFor={fieldId("radius")} changed={changed?.radius}>Within</Label>
                    <Select id={fieldId("radius")} value={radius} onChange={(e) => setRadius(e.target.value)} disabled={!location.trim()} className="disabled:opacity-50 disabled:cursor-not-allowed">
                        <option value="">Any</option>
                        {radius && !RADIUS_OPTIONS.some((r) => String(r) === radius) && (
                            <option value={radius}>{radius} mi</option>
                        )}
                        {RADIUS_OPTIONS.map((r) => (
                            <option key={r} value={String(r)}>{r} mi</option>
                        ))}
                    </Select>
                </div>
                {locationHint && <p className="col-span-2 -mt-1.5 text-[13px] text-slate-500 dark:text-slate-400">{locationHint}</p>}
            </div>
            </Group>

            <Group title="Trial">
            <div>
                <Label id={fieldId("recruiting")} changed={changed?.recruiting}>Recruitment status</Label>
                <div className="@[34rem]:max-w-sm">
                    <Segmented labelledBy={fieldId("recruiting")} value={recruiting} options={RECRUITING_OPTIONS} onChange={setRecruiting} />
                </div>
            </div>

            <div>
                <Label changed={changed?.interventions}>Intervention type</Label>
                <div className="grid grid-cols-2 @[34rem]:grid-cols-3 gap-x-3 gap-y-2">
                    {INTERVENTION_TYPE_OPTIONS.map((opt) => {
                        const checked = interventionTypes.includes(opt.value);
                        return (
                            <label
                                key={opt.value}
                                className={`flex items-center gap-2 w-full rounded-xl px-3 py-2 text-[15px] transition-all cursor-pointer ${checked
                                    ? "border border-blue-400 dark:border-blue-500 bg-blue-100 dark:bg-blue-500/30 text-blue-700 dark:text-blue-300 shadow-sm shadow-blue-500/10"
                                    : "border border-transparent bg-blue-50 dark:bg-blue-500/15 text-slate-800 dark:text-slate-100 hover:border-blue-300 dark:hover:border-blue-700 hover:text-blue-600 dark:hover:text-blue-400"
                                    }`}
                            >
                                <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() => toggleInterventionType(opt.value)}
                                    className="shrink-0 w-4 h-4 rounded accent-blue-600"
                                />
                                <span className="min-w-0 flex-1">{opt.label}</span>
                                <GlossaryTerm variant="icon" entry={interventionEntry(opt.value)} className="-my-1 -mr-1.5" />
                            </label>
                        );
                    })}
                </div>
            </div>
            </Group>
            </div>
                </div>
                {/* Same edge rule as the trial list and details: a full-width hairline once
                    fields scroll under the header; the bottom edge is the CTA's frosted dock. */}
                <div aria-hidden className={`pointer-events-none absolute top-0 ${PANEL_BLEED_INSET_X} border-t ${scrollEdgeBorder(scrolledUnder)}`} />
                {/* Same bar indicator as the trials list. This box sits inside the shell's
                    PANEL_PADDING_X (24px, 32px at xl), so shift it out to the same 4px from the card edge. */}
                <BarScrollIndicator target={scrollRef} className="-right-5! xl:-right-7!" />
            </div>

            {/* The action bar is the Chat composer's twin — same 56px pill,
                material and bottom inset, so in the dual layout it lines up
                with the composer across the gap. The left side says what will
                happen (the search so far / how many changes); the action sits
                where the composer's Send is. Pinned in a frosted dock the
                fields scroll under, so it's always reachable. */}
            <div className="typing:hidden">
            <GlassDock insetClass={PANEL_BLEED_INSET_X}>
            <div className={`${PANEL_PADDING_X} ${DOCK_PADDING_Y}`}>
            <div className={`${ASK_ROW_CLASS} flex items-end gap-2`}>
                {/* Mobile, new search: the way to Chat, where the Trials ask bar has it. (Not while
                    refining: that's a short detour with its own way out.) */}
                {mode === "new" && <DockChatButton />}
                <div className={ACTION_BAR_CLS}>
                    <p aria-live="polite" className={`min-w-0 flex-1 truncate text-base pointer-fine:text-[15px] ${canSubmit ? "text-slate-700 dark:text-slate-200" : "text-slate-400 dark:text-slate-500"}`}>
                        {mode === "refine" ? (
                            changeCount > 0 ? (
                                <span className="inline-flex items-center gap-2">
                                    <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-blue-500" />
                                    {changeCount} {changeCount === 1 ? "change" : "changes"}
                                </span>
                            ) : "No changes yet"
                        ) : canSubmit ? searchSummary : "Add a condition to search"}
                    </p>
                    {mode === "refine" && onCancel && (
                        <button type="button" onClick={onCancel} className={BAR_GHOST_CLS}>
                            Cancel
                        </button>
                    )}
                    <button type="button" onClick={handleSubmit} disabled={!canSubmit} className={BAR_PRIMARY_CLS}>
                        {mode === "refine" ? "Apply" : "Find trials"}
                        {mode === "new" && <ArrowRight aria-hidden className="h-4 w-4" strokeWidth={2.25} />}
                    </button>
                </div>
            </div>
            </div>
            </GlassDock>
            </div>
        </div>
    );
}
