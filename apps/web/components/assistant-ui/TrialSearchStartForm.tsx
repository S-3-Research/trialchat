"use client";

import { useEffect, useId, useRef, useState, type ComponentPropsWithoutRef, type FocusEvent, type KeyboardEvent } from "react";
import { useAui } from "@assistant-ui/react";
import { ChevronDown, Search } from "lucide-react";
import { useTrialSearch } from "@/contexts/TrialSearchContext";
import type { TrialSearchCriteria, TrialSearchSort } from "@/lib/types/trialSearch";
import { US_STATES, toStateCode } from "@/lib/usLocations";
import { readMatchProfile } from "@/lib/matchProfile";
import { routedMessage } from "@/lib/agentRoute";
import { criteriaToSearchArgs } from "./TrialSearchChatBridge";
import { BarScrollIndicator } from "@/components/ui/BarScrollIndicator";
import { DockChatButton } from "@/components/MobileDock";
import { GlassDock } from "./AskInput";
import { PANEL_BLEED_INSET_X, PANEL_PADDING_X, scrollEdgeBorder } from "./TrialPanelShell";
import { useScrolledPast } from "@/hooks/useScrolledPast";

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
    initialSort?: TrialSearchSort;
    onSubmitted?: () => void;
    onCancel?: () => void;
}) {
    const aui = useAui();
    const { updateTrialSearch } = useTrialSearch();
    const c = initialCriteria ?? {};
    // New searches start with the site's core condition pre-filled (same
    // default as the home-page Match modal), so the form is ready to submit.
    const [conditions, setConditions] = useState(
        c.conditions?.join(", ") ?? (mode === "new" ? CONDITION_PRESETS[0] : "")
    );
    const [city, setCity] = useState(c.city ?? "");
    const [zipcode, setZipcode] = useState(c.zipcode ?? "");
    const [state, setState] = useState(toStateCode(c.state) ?? c.state ?? "");
    const [radius, setRadius] = useState(c.pref_distance !== undefined ? String(c.pref_distance) : "");
    const [sex, setSex] = useState<TrialSearchCriteria["sex"]>(c.sex ?? "all");
    const [ageMode, setAgeMode] = useState<"range" | "exact">(
        c.age === undefined && (c.min_age !== undefined || c.max_age !== undefined) ? "range" : "exact"
    );
    const [exactAge, setExactAge] = useState(c.age !== undefined ? String(c.age) : "");
    const [minAge, setMinAge] = useState(c.min_age ?? AGE_MIN);
    const [maxAge, setMaxAge] = useState(c.max_age ?? AGE_MAX);
    const [recruiting, setRecruiting] = useState<"all" | "recruiting">(c.recruitingStatus === "recruiting" ? "recruiting" : "all");
    const [interventionTypes, setInterventionTypes] = useState<string[]>(c.intervention_types ?? []);
    const [sort, setSort] = useState<TrialSearchSort>(initialSort ?? "relevance");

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
        if (!c.zipcode && zip && /^\d{5}$/.test(zip)) setZipcode(zip);
        // eslint-disable-next-line react-hooks/exhaustive-deps -- one-time pre-fill on mount
    }, []);

    const cityListId = useId();
    const stateEntry = US_STATES.find((s) => s.code === state);
    const conditionList = conditions.split(",").map((x) => x.trim()).filter(Boolean);
    const hasCondition = (preset: string) => conditionList.some((x) => x.toLowerCase() === preset.toLowerCase());
    const toggleConditionPreset = (preset: string) =>
        setConditions(
            (hasCondition(preset)
                ? conditionList.filter((x) => x.toLowerCase() !== preset.toLowerCase())
                : [...conditionList, preset]
            ).join(", ")
        );

    const toggleInterventionType = (v: string) =>
        setInterventionTypes((prev) => (prev.includes(v) ? prev.filter((x) => x !== v) : [...prev, v]));

    const handleMinAgeChange = (value: number) => setMinAge(Math.min(value, maxAge));
    const handleMaxAgeChange = (value: number) => setMaxAge(Math.max(value, minAge));

    const criteria: TrialSearchCriteria = {
        conditions: conditions ? conditions.split(",").map((s) => s.trim()).filter(Boolean) : undefined,
        city: city || undefined,
        zipcode: zipcode || undefined,
        state: state || undefined,
        pref_distance: radius ? Number(radius) : undefined,
        sex,
        age: ageMode === "exact" && exactAge ? Number(exactAge) : undefined,
        min_age: ageMode === "range" && (minAge > AGE_MIN || maxAge < AGE_MAX) ? minAge : undefined,
        max_age: ageMode === "range" && (minAge > AGE_MIN || maxAge < AGE_MAX) ? maxAge : undefined,
        recruitingStatus: recruiting,
        intervention_types: interventionTypes.length ? interventionTypes : undefined,
    };

    // Only a condition is required for a new search; location is optional
    // (the API then searches nationwide). Refining has no required fields.
    const canSubmit = mode === "refine" || conditionList.length > 0;
    const requiredMark = mode === "new" ? (
        <span aria-hidden="true" className="ml-0.5 text-blue-600 dark:text-blue-400">*</span>
    ) : null;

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
        // `h-full` here needs a parent with a *definite* height to resolve
        // against — true for the "refine" (edit-filters) usage, where this
        // component is a direct child of TrialPanelShell's own `absolute
        // inset-0` scroll container, but NOT for the "new search" (idle)
        // usage in TrialPanel.tsx, which wraps this in a plain
        // opacity/pointer-events div with no height of its own. When that
        // chain breaks, `h-full`/`flex-1` below collapse to content size
        // instead of the available box, so the CTA footer stops being
        // pinned and just scrolls away with the rest of the form instead
        // (only visible once the content is tall enough to need to
        // scroll at all — e.g. refine mode, with the criteria chips row
        // above eating extra vertical space). Fixed at the source in
        // TrialPanel.tsx by giving that wrapper `h-full` too, but this
        // component intentionally doesn't assume that — if you add a new
        // call site, make sure its immediate parent has a definite height.
        <div ref={rootRef} onFocus={handleFocus} onBlur={handleBlur} onKeyDown={handleKeyDown} className="relative h-full flex flex-col">
            <div className="relative flex-1 min-h-0">
                <div ref={scrollRef} className="absolute inset-y-0 -inset-x-2 overflow-y-auto bar-scroll px-2 pt-2" style={{ paddingBottom: "calc(var(--dock-h, 0px) + 0.5rem)" }}>
                {/* Rows below reflow on the form's own width (container queries), not the viewport's —
                    the panel can be narrow on a wide screen (dual layout, resized chat). */}
                <div className="@container flex flex-col gap-5 pb-2">

            <div>
                <label className={LABEL_CLS}><span>Condition(s){requiredMark}</span></label>
                <div className="rounded-xl border border-transparent bg-blue-50 dark:bg-blue-500/15 focus-within:border-blue-400 dark:focus-within:border-blue-500 focus-within:ring-2 focus-within:ring-blue-500/20 dark:focus-within:ring-blue-500/30 transition-all">
                    <input
                        type="text"
                        value={conditions}
                        onChange={(e) => setConditions(e.target.value)}
                        placeholder="e.g. Alzheimer's disease"
                        enterKeyHint="next"
                        className="w-full bg-transparent px-4 pt-2 pb-1.5 text-base pointer-fine:text-[15px] text-slate-800 dark:text-slate-100 placeholder-slate-400 dark:placeholder-slate-500 focus:outline-none"
                    />
                    <div className="flex flex-wrap gap-1.5 px-3 pb-2">
                        {CONDITION_PRESETS.map((preset) => {
                            const on = hasCondition(preset);
                            return (
                                <button
                                    key={preset}
                                    type="button"
                                    aria-pressed={on}
                                    onClick={() => toggleConditionPreset(preset)}
                                    className={`rounded-full px-2.5 py-0.5 text-xs font-medium border transition-colors ${on
                                        ? "border-blue-400 dark:border-blue-500 bg-blue-100 dark:bg-blue-500/30 text-blue-700 dark:text-blue-300"
                                        : "border-blue-200 dark:border-blue-500/30 text-slate-600 dark:text-slate-300 hover:border-blue-300 dark:hover:border-blue-700 hover:text-blue-600 dark:hover:text-blue-400"
                                        }`}
                                >
                                    {on ? "✓ " : "+ "}{preset}
                                </button>
                            );
                        })}
                    </div>
                </div>
            </div>

            <div className="grid grid-cols-1 @[38rem]:grid-cols-2 gap-x-3 gap-y-5">
            <div>
                <label className={LABEL_CLS}>Sex</label>
                <div className="grid grid-cols-3 gap-3" role="radiogroup" aria-label="Sex">
                    {SEX_OPTIONS.map((opt) => {
                        const checked = sex === opt.value;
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
                                    role="radio"
                                    aria-checked={checked}
                                    checked={checked}
                                    onChange={() => setSex(opt.value)}
                                    className="shrink-0 w-4 h-4 rounded accent-blue-600"
                                />
                                {opt.label}
                            </label>
                        );
                    })}
                </div>
            </div>

            <div>
                <div className={LABEL_ROW_CLS}>
                    <label className={LABEL_TEXT_CLS}>Age</label>
                    <div className="flex rounded-lg border border-slate-200 dark:border-slate-700 overflow-hidden text-[11px] font-semibold">
                        <button
                            type="button"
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
                            onClick={() => setAgeMode("range")}
                            className={`px-2.5 py-1 transition-colors border-l border-slate-200 dark:border-slate-700 ${ageMode === "range"
                                ? "bg-blue-50 dark:bg-blue-900/30 text-blue-600 dark:text-blue-400"
                                : "bg-white dark:bg-slate-900 text-slate-500 dark:text-slate-400 hover:text-blue-600 dark:hover:text-blue-400"
                                }`}
                        >
                            Range
                        </button>
                    </div>
                </div>

                {ageMode === "exact" ? (
                    <input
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

            <div className="grid grid-cols-2 @[42rem]:grid-cols-4 gap-x-3 gap-y-5">
                <div>
                    <label className={LABEL_CLS}>State</label>
                    <Select value={state} onChange={(e) => setState(e.target.value)}>
                        <option value="">Any state</option>
                        {state && !stateEntry && <option value={state}>{state}</option>}
                        {US_STATES.map((s) => (
                            <option key={s.code} value={s.code}>{s.name}</option>
                        ))}
                    </Select>
                </div>
                <div>
                    <label className={LABEL_CLS}>City</label>
                    <input
                        type="text"
                        list={cityListId}
                        enterKeyHint="next"
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        placeholder={stateEntry ? "Pick or type" : "e.g. San Diego"}
                        className={FIELD_CLS}
                    />
                    <datalist id={cityListId}>
                        {stateEntry?.cities.map((name) => <option key={name} value={name} />)}
                    </datalist>
                </div>
                <div>
                    <label className={LABEL_CLS}>ZIP code</label>
                    <input
                        type="text"
                        inputMode="numeric"
                        autoComplete="postal-code"
                        enterKeyHint="done"
                        value={zipcode}
                        onChange={(e) => setZipcode(e.target.value.replace(/\D/g, "").slice(0, 5))}
                        placeholder="e.g. 92130"
                        className={FIELD_CLS}
                    />
                </div>
                <div>
                    <label className={LABEL_CLS}>Radius</label>
                    <Select value={radius} onChange={(e) => setRadius(e.target.value)}>
                        <option value="">Any distance</option>
                        {radius && !RADIUS_OPTIONS.some((r) => String(r) === radius) && (
                            <option value={radius}>{radius} mi</option>
                        )}
                        {RADIUS_OPTIONS.map((r) => (
                            <option key={r} value={String(r)}>{r} mi</option>
                        ))}
                    </Select>
                </div>
            </div>

            <div className="grid grid-cols-1 @[40rem]:grid-cols-2 gap-x-3 gap-y-5">
                <div>
                    <label className={LABEL_CLS}>Recruitment status</label>
                    <div className="grid grid-cols-2 gap-3" role="radiogroup" aria-label="Recruitment status">
                        {RECRUITING_OPTIONS.map((opt) => {
                            const checked = recruiting === opt.value;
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
                                        role="radio"
                                        aria-checked={checked}
                                        checked={checked}
                                        onChange={() => setRecruiting(opt.value)}
                                        className="shrink-0 w-4 h-4 rounded accent-blue-600"
                                    />
                                    {opt.label}
                                </label>
                            );
                        })}
                    </div>
                </div>
                <div>
                    <label className={LABEL_CLS}>Sort</label>
                    <Select
                        value={sort}
                        onChange={(e) => setSort(e.target.value as TrialSearchSort)}
                    >
                        <option value="relevance">Relevance</option>
                        <option value="distance">Distance</option>
                    </Select>
                </div>
            </div>

            <div>
                <label className={LABEL_CLS}>Intervention type</label>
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
                                {opt.label}
                            </label>
                        );
                    })}
                </div>
            </div>
            </div>
                </div>
                {/* Same edge rule as the trial list and details: a full-width hairline once
                    fields scroll under the header; the bottom edge is the CTA's frosted dock. */}
                <div aria-hidden className={`pointer-events-none absolute top-0 ${PANEL_BLEED_INSET_X} border-t ${scrollEdgeBorder(scrolledUnder)}`} />
                {/* Same bar indicator as the trials list. This box sits inside the shell's
                    PANEL_PADDING_X (24px, 32px at xl), so shift it out to the same 4px from the card edge. */}
                <BarScrollIndicator target={scrollRef} className="-right-5! xl:-right-7!" />
            </div>

            {/* Big CTA — sends the full filter content to Chat (as one natural-
          language message) to create/advance the session, rather than
          calling the trial-search API directly (spec: structured Panel
          actions normally bypass the LLM, but this entry point is
          explicitly routed through Chat per the "shortest path" design).
          Pinned to the bottom of the panel in a frosted dock the filter
          fields scroll under, so it's always reachable without scrolling.
          Cancelling back out of refine mode is handled above the filter
          list instead (same spot/style as the "Edit filters" link that
          opened it — see TrialPanel.tsx's CriteriaRow), so this bar only
          ever needs the one submit action. */}
            <div className="typing:hidden">
            <GlassDock insetClass={PANEL_BLEED_INSET_X}>
            <div className={`${PANEL_PADDING_X} pt-5 pb-6 flex items-stretch gap-2`}>
                {/* Same look as the home-page Match modal's CTA (shimmering gradient
                    border, white fill, gradient label), sized to the Chat composer
                    (56px tall, 26px radius). The radius goes inline on the
                    shimmer-border-btn div itself (the class hardcodes 12px), and the
                    inner button uses 24px so its corners stay concentric inside the
                    2px border. */}
                <div
                    className={`shimmer-border-btn flex-1 h-14 shadow-lg shadow-blue-500/25 transition-transform ${canSubmit ? "hover:scale-[1.02] active:scale-[0.98]" : "opacity-40 shadow-none"}`}
                    style={{ borderRadius: "26px" }}
                >
                    <button
                        onClick={handleSubmit}
                        disabled={!canSubmit}
                        className="w-full h-full flex items-center justify-center gap-2 text-sm font-bold bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors focus:outline-none disabled:cursor-not-allowed disabled:hover:bg-white dark:disabled:hover:bg-slate-900"
                        style={{ borderRadius: "24px" }}
                    >
                        {mode === "refine" ? (
                            <>
                                <Search className="w-4 h-4 text-blue-600" strokeWidth={2} />
                                <span className="bg-gradient-to-r from-blue-600 to-sky-500 bg-clip-text text-transparent">
                                    Apply Filters
                                </span>
                            </>
                        ) : (
                            <>
                                <svg className="w-4 h-4 text-blue-600 fill-current" viewBox="0 0 24 24" aria-hidden="true">
                                    <path d="M13 10V3L4 14h7v7l9-11h-7z" />
                                </svg>
                                <span className="bg-gradient-to-r from-blue-600 to-sky-500 bg-clip-text text-transparent">
                                    Find Matching Trials
                                </span>
                                <svg className="w-4 h-4 text-sky-500" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.5 4.5L21 12m0 0l-7.5 7.5M21 12H3" />
                                </svg>
                            </>
                        )}
                    </button>
                </div>
                {/* Mobile: the way to Chat from here, sharing the CTA's row instead of floating over it. */}
                <DockChatButton />
            </div>
            </GlassDock>
            </div>
        </div>
    );
}
