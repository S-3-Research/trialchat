import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";

/**
 * Stateless trial-search endpoint used by the shared Search Controller
 * (see contexts/TrialSearchContext.tsx). Both the Trial Panel's direct
 * structured filters and (indirectly, via the agent's own copy of this
 * same external call — see apps/agent/src/tools/trial-search.tool.ts)
 * Chat converge on the same external clinical-trials-matching API here.
 *
 * The backend does not know or care whether a request is a refine, a new
 * search, a panel filter change, or pagination — that's an
 * application-level distinction the Search Controller owns.
 */
const TRIALS_API_URL =
  "https://ltqkud1tu1.execute-api.us-west-2.amazonaws.com/Prod/get_trials";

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
 * The external API doesn't return a structured `total`/`total_pages` field
 * — it embeds them in `summary_report`'s free text, e.g. "We found total 27
 * matched trial in our database, total 6 pages." Parse them out here so
 * the panel can show an accurate count instead of just "N loaded so far".
 * Falls back to page-size-based estimation if the text ever changes shape.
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

type TrialSearchRequestBody = {
  criteria?: Record<string, unknown>;
  sort?: string;
  page?: number;
  pageSize?: number;
};

export async function POST(request: NextRequest) {
  const apiKey = process.env.CLINICAL_TRIALS_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { success: false, error: "Clinical trials API key not configured" },
      { status: 500 }
    );
  }

  let body: TrialSearchRequestBody;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { success: false, error: "Invalid JSON body" },
      { status: 400 }
    );
  }

  const criteria = body.criteria ?? {};
  const page = Math.max(1, Number(body.page ?? 1));
  const pageSize = Number(body.pageSize ?? 10);

  // Map our criteria shape -> external API shape. The API now natively
  // supports `overall_status` (recruiting / not_recruiting), so forward
  // our app-level `recruitingStatus` flag as that instead of filtering
  // client-side after the fact.
  const requestBody: Record<string, unknown> = { ...criteria, page };
  if (
    criteria.recruitingStatus === "recruiting" ||
    criteria.recruitingStatus === "not_recruiting"
  ) {
    requestBody.overall_status = criteria.recruitingStatus;
  }
  // The API returns 5 per page unless `item_per_page` is set; `top_n` is
  // now the overall count, not the page size.
  requestBody.item_per_page = pageSize;
  delete requestBody.recruitingStatus;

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
      return NextResponse.json(
        {
          success: false,
          error: `Clinical trials API error: ${response.status}`,
          details: errorData,
        },
        { status: response.status }
      );
    }

    const data = (await response.json()) as {
      matched_trial?: RawMatchedTrial[];
      summary_report?: string;
      total?: number;
    };

    const trials = (data.matched_trial ?? []).map(flattenTrial);

    const { total: parsedTotal, totalPages } = parseTotalsFromSummary(
      data.summary_report
    );
    const total = data.total ?? parsedTotal ?? trials.length;
    const hasNextPage =
      typeof totalPages === "number"
        ? page < totalPages
        : trials.length >= pageSize;

    return NextResponse.json({
      success: true,
      trials,
      summary: data.summary_report ?? `Found ${trials.length} matching trials`,
      pagination: {
        page,
        pageSize,
        total,
        totalPages,
        hasNextPage,
      },
    });
  } catch (error) {
    return NextResponse.json(
      {
        success: false,
        error:
          error instanceof Error
            ? error.message
            : "Failed to fetch clinical trials",
      },
      { status: 500 }
    );
  }
}
