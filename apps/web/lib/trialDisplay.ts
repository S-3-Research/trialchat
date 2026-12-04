import type { Trial, TrialLocation, TrialMatchReport } from "@/lib/types/trialSearch";
import { toStateCode } from "@/lib/usLocations";

/** Normalizes inconsistent API casing (e.g. "SAN DIEGO", "san diego") to Title Case for display. */
export function toTitleCase(s: string): string {
  return s.replace(/\w\S*/g, (w) => w[0].toUpperCase() + w.slice(1).toLowerCase());
}

/**
 * "60–85", "55+", "Up to 85", or undefined when the trial has no age
 * bounds. The API sends `null` (not just a missing key) for an open-ended
 * bound, so both are treated as "no bound".
 */
export function formatAgeRange(min?: number | null, max?: number | null): string | undefined {
  const hasMin = min != null && min > 0;
  const hasMax = max != null;
  if (hasMin && hasMax) return `${min}–${max}`;
  if (hasMin) return `${min}+`;
  if (hasMax) return `Up to ${max}`;
  return undefined;
}

/** "San Diego, CA" — 2-letter code for US states, Title Case otherwise. */
export function formatPlace(loc: Pick<TrialLocation, "city" | "state" | "country">): string | undefined {
  const city = loc.city ? toTitleCase(loc.city) : undefined;
  const state = loc.state
    ? toStateCode(loc.state) ?? (loc.state.length === 2 ? loc.state.toUpperCase() : toTitleCase(loc.state))
    : undefined;
  return [city, state].filter(Boolean).join(", ") || (loc.country ? toTitleCase(loc.country) : undefined);
}

/** "biological/vaccine" → "Biological / Vaccine", "dietary_supplement" → "Dietary Supplement". */
export function formatIntervention(type: string): string {
  return type
    .split("/")
    .map((part) => toTitleCase(part.replace(/_/g, " ").trim()))
    .join(" / ");
}

/** The raw types worth showing: drops the catch-all "other" unless it's the only type. */
export function displayedInterventionTypes(types: string[] | undefined, max = Infinity): string[] {
  if (!types?.length) return [];
  const specific = types.filter((t) => t.toLowerCase() !== "other");
  return (specific.length ? specific : types).slice(0, max);
}

/** "Drug, Behavioral" — see `displayedInterventionTypes`. */
export function formatInterventions(types: string[] | undefined, max = Infinity): string | undefined {
  const shown = displayedInterventionTypes(types, max);
  return shown.length ? shown.map(formatIntervention).join(", ") : undefined;
}

// TODO: remove once the trials API returns `brief_summary` (mapped to `Trial.summary`).
const PLACEHOLDER_SUMMARY =
  "This study is testing whether an investigational treatment is safe and helps people with this condition. Participants are followed over several visits, where the study team checks symptoms, runs routine tests, and compares results with a control group to see how well the treatment works.";

/** The trial's plain-language overview, falling back to placeholder copy while the API lacks it. */
export function trialSummary(trial: Pick<Trial, "summary">): string {
  return trial.summary?.trim() || PLACEHOLDER_SUMMARY;
}

export type MatchStatus = "met" | "unmet" | "unchecked";
export type MatchItem = { key: string; status: MatchStatus; label: string; text: string };

const LABELS: Record<string, string> = {
  age: "Age",
  sex: "Sex",
  location: "Location",
  phase: "Phase",
  intervention_type: "Intervention type",
  overall_status: "Recruitment status",
};

// The API reports a criterion the user never set as a passing check
// ("User didn't provide age information", "No phase preference provided").
const NOT_PROVIDED_RE = /didn'?t provide|did not provide|not provided?|no [\w\s]*preference/i;

/** Makes the API's raw `result_text` presentable: enum reprs, brackets, typos. */
function cleanReportText(raw: string): string {
  return raw
    .replace(/<\w+\.(\w+):\s*'[^']*'>/g, (_, name: string) =>
      toTitleCase(name.replace(/_/g, " ").replace(/([a-z])(\d)/gi, "$1 $2"))
    )
    .replace(/[[\]]/g, "")
    .replace(/requirment/gi, "requirement");
}

/**
 * Plain-language version of one API match report. The API's own text is
 * written for developers; this maps each known filter + outcome to a short
 * sentence, and distinguishes "matched" from "not checked because you
 * didn't set it".
 */
export function describeMatchReport(r: TrialMatchReport, trial: Trial): MatchItem {
  const label = LABELS[r.filter_type] ?? toTitleCase(r.filter_type.replace(/_/g, " "));
  const status: MatchStatus = !r.result ? "unmet" : NOT_PROVIDED_RE.test(r.result_text) ? "unchecked" : "met";
  const ages = formatAgeRange(trial.min_age, trial.max_age);
  const nearest = trial.locations?.[0]?.distance_miles;
  let text: string | undefined;
  switch (r.filter_type) {
    case "age":
      text =
        status === "met"
          ? `Your age is within this trial's range${ages ? ` (${ages})` : ""}`
          : status === "unmet"
          ? `Your age is outside this trial's range${ages ? ` (${ages})` : ""}`
          : "Not checked — no age entered";
      break;
    case "sex":
      text =
        status === "met"
          ? trial.sex === "all" || /no requi?re?ment/i.test(r.result_text)
            ? "Open to all sexes"
            : "Matches this trial's sex requirement"
          : status === "unmet"
          ? `This trial is limited to ${trial.sex && trial.sex !== "all" ? trial.sex : "another sex"}`
          : "Not checked — no sex selected";
      break;
    case "location":
      text =
        status === "met"
          ? `A site is within your search area${nearest != null ? ` (nearest ${nearest} mi)` : ""}`
          : status === "unmet"
          ? "No site within your search area"
          : "Not checked — no location entered";
      break;
    case "phase":
      text = status === "met" ? "One of your selected phases" : status === "unmet" ? "Not one of your selected phases" : "Any phase — no filter set";
      break;
    case "intervention_type":
      text =
        status === "met"
          ? "One of your selected intervention types"
          : status === "unmet"
          ? "Not one of your selected intervention types"
          : "Any type — no filter set";
      break;
    case "overall_status":
      text =
        status === "met"
          ? "Matches your recruitment status filter"
          : status === "unmet"
          ? "Doesn't match your recruitment status filter"
          : "Any status — no filter set";
      break;
  }
  return { key: r.filter_type, status, label, text: text ?? cleanReportText(r.result_text) };
}

export function summarizeMatch(trial: Trial) {
  const items = (trial.reports ?? []).map((r) => describeMatchReport(r, trial));
  return {
    items,
    met: items.filter((i) => i.status === "met"),
    unmet: items.filter((i) => i.status === "unmet"),
    unchecked: items.filter((i) => i.status === "unchecked"),
  };
}
