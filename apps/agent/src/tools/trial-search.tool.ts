import { z } from "zod";
import type { AgentTool } from "./registry.js";

/**
 * Clinical trial search tool. Ported from the legacy ChatKit tool handler
 * (the former web tools API) — calls the same
 * external clinical-trials-matching API directly from the agent process.
 *
 * Requires CLINICAL_TRIALS_API_KEY in apps/agent's environment.
 */
const TRIALS_API_URL =
  "https://ltqkud1tu1.execute-api.us-west-2.amazonaws.com/Prod/get_trials";

const DEFAULT_ITEMS_PER_PAGE = 10;

const INTERVENTION_TYPES = [
  "drug",
  "device",
  "biological/vaccine",
  "procedure/surgery",
  "radiation",
  "behavioral",
  "genetic",
  "dietary_supplement",
  "combination_product",
  "diagnostic_test",
  "other",
] as const;

const PHASES = [
  "na",
  "early_phase1",
  "phase1",
  "phase2",
  "phase3",
  "phase4",
] as const;

export const trialSearchSchema = z.object({
  age: z
    .number()
    .int()
    .min(0)
    .max(200)
    .optional()
    .describe("Age of the patient, must be between 0 and 200."),
  min_age: z
    .number()
    .int()
    .min(0)
    .max(200)
    .optional()
    .describe("Minimum age of the patient, must be between 0 and 200."),
  max_age: z
    .number()
    .int()
    .min(0)
    .max(200)
    .optional()
    .describe("Maximum age of the patient, must be between 0 and 200."),
  sex: z
    .enum(["male", "female", "all"])
    .optional()
    .describe("Sex of the patient, represented as an enumeration."),
  street: z.string().optional().describe("Street address of the location"),
  city: z.string().optional().describe("City of the location"),
  county: z.string().optional().describe("County of the location"),
  state: z.string().optional().describe("State or province of the location"),
  country: z.string().optional().describe("Country of the location"),
  zipcode: z.string().optional().describe("Postal code of the location"),
  lon: z.number().optional().describe("Longitude of the location"),
  lat: z.number().optional().describe("Latitude of the location"),
  conditions: z
    .array(z.string())
    .optional()
    .describe("List of medical conditions the patient has, e.g. ['Alzheimer Disease']"),
  pref_distance: z
    .number()
    .int()
    .optional()
    .describe("Preferred maximum distance (in miles) for clinical trials."),
  drive_duration: z
    .number()
    .optional()
    .describe(
      "Preferred maximum driving duration (in hours) to the clinical trial location."
    ),
  start_year: z
    .number()
    .int()
    .optional()
    .describe("Preferred start year for the clinical trial."),
  start_month: z
    .number()
    .int()
    .optional()
    .describe("Preferred start month for the clinical trial."),
  start_day: z
    .number()
    .int()
    .optional()
    .describe("Preferred start day for the clinical trial."),
  end_year: z
    .number()
    .int()
    .optional()
    .describe("Preferred end year for the clinical trial."),
  end_month: z
    .number()
    .int()
    .optional()
    .describe("Preferred end month for the clinical trial."),
  end_day: z
    .number()
    .int()
    .optional()
    .describe("Preferred end day for the clinical trial."),
  top_n: z
    .number()
    .int()
    .optional()
    .describe(
      "Number of clinical trials to show overall, based on the matching criteria."
    ),
  item_per_page: z
    .number()
    .int()
    .optional()
    .describe(
      "Number of clinical trials to show on each page. Defaults to 10; usually omit."
    ),
  intervention_types: z
    .array(z.enum(INTERVENTION_TYPES))
    .optional()
    .describe("List of preferred intervention types for the clinical trials."),
  overall_status: z
    .enum(["recruiting", "not_recruiting"])
    .optional()
    .describe(
      "The preferred status of the clinical trial, select from 'recruiting' and 'not_recruiting'."
    ),
  phases: z
    .array(z.enum(PHASES))
    .optional()
    .describe("List of preferred clinical trial phases."),
  page: z
    .number()
    .int()
    .optional()
    .describe("The page number for the clinical trial result to show."),
});

export type TrialSearchArgs = z.infer<typeof trialSearchSchema>;

// The external API nests trial fields under `clinical_trial`, locations
// under `matched_locations[].facility_info.facility_location`, and match
// diagnostics under `reports`. Flatten this into the simple shape the web
// UI (apps/web/components/assistant-ui/tool-ui.tsx) renders.
type RawFacilityLocation = {
  city?: string | null;
  state?: string | null;
  country?: string | null;
  zipcode?: string | null;
};

type RawMatchedLocation = {
  facility_info?: {
    facility_location?: RawFacilityLocation;
    facility_name?: string | null;
    facility_recruitment_status?: string | null;
    facility_google_map_link?: string | null;
  };
  distance?: { value?: number | null; unit?: string | null } | null;
};

type RawDate = { year?: number | null; month?: number | null; day?: number | null } | null;

type RawMatchReport = {
  result: boolean;
  filter_type: string;
  result_text: string;
};

type RawMatchedTrial = {
  clinical_trial?: {
    id?: string;
    title?: string;
    recruitment_status?: string;
    overall_status?: string;
    conditions?: string[];
    phases?: string[];
    intervention_types?: string[];
    /** Plain-language study overview (ClinicalTrials.gov briefSummary). */
    brief_summary?: string | null;
    eligibility_summary?: string;
    min_age?: number;
    max_age?: number;
    links?: string[];
    sex?: string | null;
    start_date?: RawDate;
    end_date?: RawDate;
    study_type?: string | null;
    allow_healthy_volunteers?: boolean | null;
    all_official_links?: string[] | null;
  };
  matched_locations?: RawMatchedLocation[];
  reports?: RawMatchReport[];
  rank?: number;
};

const MAX_LOCATIONS = 10;

function formatRawDate(d: RawDate | undefined): string | undefined {
  if (!d?.year) return undefined;
  const pad = (n: number) => String(n).padStart(2, "0");
  return [String(d.year), d.month ? pad(d.month) : null, d.month && d.day ? pad(d.day) : null]
    .filter(Boolean)
    .join("-");
}

function toMiles(distance: RawMatchedLocation["distance"]): number | undefined {
  if (distance?.value == null) return undefined;
  return /^k/i.test(distance.unit ?? "") ? Math.round(distance.value * 0.621371) : distance.value;
}

function flattenTrial(raw: RawMatchedTrial) {
  const ct = raw.clinical_trial ?? {};
  // Nearest sites first; capped so a trial with dozens of sites doesn't
  // bloat the persisted search state (and the agent context built from it).
  const locations = (raw.matched_locations ?? [])
    .filter((loc) => !!loc.facility_info?.facility_location)
    .map((loc) => {
      const f = loc.facility_info!;
      const l = f.facility_location!;
      return {
        city: l.city ?? undefined,
        state: l.state ?? undefined,
        country: l.country ?? undefined,
        zipcode: l.zipcode ?? undefined,
        facility_name: f.facility_name ?? undefined,
        recruitment_status: f.facility_recruitment_status ?? undefined,
        map_link: f.facility_google_map_link ?? undefined,
        distance_miles: toMiles(loc.distance),
      };
    })
    .sort((a, b) => (a.distance_miles ?? Infinity) - (b.distance_miles ?? Infinity))
    .slice(0, MAX_LOCATIONS);

  return {
    id: ct.id,
    title: ct.title,
    recruitment_status: ct.recruitment_status,
    overall_status: ct.overall_status,
    conditions: ct.conditions,
    phases: ct.phases,
    intervention_types: ct.intervention_types,
    summary: ct.brief_summary ?? undefined,
    eligibility_summary: ct.eligibility_summary,
    min_age: ct.min_age,
    max_age: ct.max_age,
    links: ct.links,
    official_links: ct.all_official_links ?? undefined,
    sex: ct.sex ?? undefined,
    start_date: formatRawDate(ct.start_date),
    end_date: formatRawDate(ct.end_date),
    study_type: ct.study_type ?? undefined,
    allow_healthy_volunteers: ct.allow_healthy_volunteers ?? undefined,
    locations,
    reports: raw.reports,
    rank: raw.rank,
  };
}

/**
 * The external API embeds the true total count/page count in
 * `summary_report`'s free text (e.g. "...total 27 matched trial in our
 * database, total 6 pages.") rather than a structured field — parse it
 * out so the web app's Trial Panel can show an accurate count. See the
 * mirrored parser in apps/web/app/api/trial-search/route.ts.
 */
function parseTotalsFromSummary(summary: string | undefined): {
  total?: number;
  totalPages?: number;
} {
  if (!summary) return {};
  const totalMatch = summary.match(/total\s+(\d+)\s+matched trial/i);
  const pagesMatch = summary.match(/total\s+(\d+)\s+pages?/i);
  return {
    total: totalMatch ? Number(totalMatch[1]) : undefined,
    totalPages: pagesMatch ? Number(pagesMatch[1]) : undefined,
  };
}

export async function searchTrials(args: TrialSearchArgs) {
  const apiKey = process.env.CLINICAL_TRIALS_API_KEY;
  if (!apiKey) {
    return {
      success: false,
      error: "Clinical trials API key not configured on the agent.",
    };
  }

  // The API defaults to 5 per page; keep the chat path in line with the Trial Panel's 10.
  const requestBody: Record<string, unknown> = {
    ...args,
    item_per_page: args.item_per_page ?? DEFAULT_ITEMS_PER_PAGE,
    page: args.page ?? 1,
  };

  try {
    const response = await fetch(TRIALS_API_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
      },
      body: JSON.stringify(requestBody),
    });

    if (!response.ok) {
      const errorData = await response.json().catch(() => ({}));
      return {
        success: false,
        error: `Clinical trials API error: ${response.status}`,
        details: errorData,
      };
    }

    const data = (await response.json()) as {
      matched_trial?: RawMatchedTrial[];
      summary_report?: string;
    };
    const matchedTrials = (data.matched_trial ?? []).map(flattenTrial);
    const { total, totalPages } = parseTotalsFromSummary(data.summary_report);

    return {
      success: true,
      count: matchedTrials.length,
      trials: matchedTrials,
      total,
      totalPages,
      page: args.page ?? 1,
      summary:
        data.summary_report ?? `Found ${matchedTrials.length} matching trials`,
    };
  } catch (error) {
    return {
      success: false,
      error:
        error instanceof Error ? error.message : "Failed to fetch clinical trials",
    };
  }
}

const MAX_MODEL_ELIGIBILITY_CHARS = 300;

/**
 * Compact view of a search result for the model. The full result (links,
 * full eligibility text, every match report) still reaches the web app via
 * the ToolMessage artifact for the Trial Panel; the model only needs enough
 * to confirm the search and answer brief follow-ups. Trimming this cuts the
 * second api_agent model call's input roughly in half.
 */
const PHASE_LABELS: Record<(typeof PHASES)[number], string> = {
  na: "N/A",
  early_phase1: "Early Phase 1",
  phase1: "Phase 1",
  phase2: "Phase 2",
  phase3: "Phase 3",
  phase4: "Phase 4",
};

function formatDate(y?: number, m?: number, d?: number) {
  if (!y) return undefined;
  return [y, m && String(m).padStart(2, "0"), d && String(d).padStart(2, "0")].filter(Boolean).join("-");
}

/**
 * Every filter actually sent to the API, as one human-readable string, so
 * the (minimal-reasoning) summary call can echo it verbatim instead of
 * reconstructing it — and can't silently drop one.
 */
export function formatAppliedFilters(args: TrialSearchArgs): string {
  const parts: string[] = [];
  if (args.conditions?.length) parts.push(args.conditions.join(" / "));
  if (args.age != null) parts.push(`age ${args.age}`);
  if (args.min_age != null && args.max_age != null) parts.push(`ages ${args.min_age}-${args.max_age}`);
  else if (args.min_age != null) parts.push(`age ${args.min_age}+`);
  else if (args.max_age != null) parts.push(`age up to ${args.max_age}`);
  if (args.sex && args.sex !== "all") parts.push(args.sex);
  const place = [args.street, args.city, args.county, args.state, args.zipcode, args.country]
    .filter(Boolean)
    .join(", ") || (args.lat != null && args.lon != null ? `${args.lat}, ${args.lon}` : "");
  if (place) {
    parts.push(args.pref_distance != null ? `within ${args.pref_distance} miles of ${place}` : `near ${place}`);
  } else if (args.pref_distance != null) {
    parts.push(`within ${args.pref_distance} miles`);
  }
  if (args.drive_duration != null) parts.push(`within ${args.drive_duration} h drive`);
  if (args.overall_status) parts.push(args.overall_status === "recruiting" ? "recruiting" : "not recruiting");
  if (args.phases?.length) parts.push(args.phases.map((p) => PHASE_LABELS[p]).join(" / "));
  if (args.intervention_types?.length)
    parts.push(`intervention: ${args.intervention_types.map((t) => t.replace(/_/g, " ")).join(" / ")}`);
  const start = formatDate(args.start_year, args.start_month, args.start_day);
  const end = formatDate(args.end_year, args.end_month, args.end_day);
  if (start) parts.push(`starting from ${start}`);
  if (end) parts.push(`ending by ${end}`);
  return parts.join(" · ");
}

export function toModelContent(result: unknown, args: TrialSearchArgs) {
  const r = result as Awaited<ReturnType<typeof searchTrials>>;
  if (!r.success || !("trials" in r) || !r.trials) return r;
  return {
    ...r,
    applied_filters: formatAppliedFilters(args),
    trials: r.trials.map((t) => {
      const unmet = (t.reports ?? []).filter((rep) => !rep.result).map((rep) => rep.result_text);
      const eligibility = t.eligibility_summary;
      return {
        id: t.id,
        title: t.title,
        status: t.overall_status ?? t.recruitment_status,
        phases: t.phases,
        conditions: t.conditions,
        intervention_types: t.intervention_types,
        min_age: t.min_age,
        max_age: t.max_age,
        locations: t.locations?.slice(0, 3).map((l) => ({ city: l.city, state: l.state, distance_miles: l.distance_miles })),
        eligibility:
          eligibility && eligibility.length > MAX_MODEL_ELIGIBILITY_CHARS
            ? eligibility.slice(0, MAX_MODEL_ELIGIBILITY_CHARS) + "…"
            : eligibility,
        ...(unmet.length ? { unmet_criteria: unmet } : {}),
      };
    }),
  };
}

export const trialSearchTool: AgentTool<TrialSearchArgs> = {
  toModelContent,
  name: "trial_search",
  activityLabel: "Searching clinical trials",
  description:
    "Search for clinical trials matching patient criteria including age, sex, location, medical conditions, and preferences. Returns a list of matching trials with detailed information and match reports.",
  schema: trialSearchSchema,
  execute: searchTrials,
};
