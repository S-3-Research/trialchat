/**
 * Canonical shared trial-search state.
 *
 * This is the single source of truth for "what trial search is currently
 * active" — both the Chat agent (via the `trial_search` tool) and the
 * Trial Panel (via direct structured filter controls) read and write this
 * same state through the Search Controller (see
 * contexts/TrialSearchContext.tsx). Neither Chat nor the Trial Panel owns
 * its own parallel copy.
 */

export type TrialLocation = {
  city?: string;
  state?: string;
  country?: string;
  zipcode?: string;
  facility_name?: string;
  /** This site's own recruitment status (can differ from the trial's). */
  recruitment_status?: string;
  map_link?: string;
  /** Distance from the searched location, when the search had one. */
  distance_miles?: number;
};

export type TrialMatchReport = {
  result: boolean;
  filter_type: string;
  result_text: string;
};

export type Trial = {
  id?: string;
  title?: string;
  recruitment_status?: string;
  summary?: string;
  locations?: TrialLocation[];
  phases?: string[];
  conditions?: string[];
  intervention_types?: string[];
  rank?: number;
  /** Per-criteria match diagnostics from the external API's `reports[]`. */
  reports?: TrialMatchReport[];
  eligibility_summary?: string;
  min_age?: number;
  max_age?: number;
  links?: string[];
  official_links?: string[];
  sex?: string;
  /** "YYYY", "YYYY-MM" or "YYYY-MM-DD". */
  start_date?: string;
  end_date?: string;
  study_type?: string;
  allow_healthy_volunteers?: boolean;
};

/** Structured criteria for a trial search — mirrors the external trials API. */
export type TrialSearchCriteria = {
  conditions?: string[];
  age?: number;
  min_age?: number;
  max_age?: number;
  sex?: "male" | "female" | "all";
  city?: string;
  state?: string;
  county?: string;
  country?: string;
  zipcode?: string;
  street?: string;
  lat?: number;
  lon?: number;
  pref_distance?: number;
  drive_duration?: number;
  intervention_types?: string[];
  phases?: string[];
  recruitingStatus?: "recruiting" | "not_recruiting" | "all";
  /** Escape hatch for less-common filters without widening this type. */
  otherFilters?: Record<string, unknown>;
};

export type TrialSearchSort = "relevance" | "distance";

export type TrialSearchStatus =
  | "idle"
  | "searching"
  | "loading-more"
  | "success"
  | "error";

export type TrialSearchPagination = {
  page: number;
  pageSize: number;
  total: number;
  totalPages?: number;
  hasNextPage: boolean;
};

export type TrialSearchState = {
  /** Last chat tool result already incorporated into this snapshot. */
  lastAppliedToolCallId?: string;
  id: string;
  query?: string;
  criteria: TrialSearchCriteria;
  sort?: TrialSearchSort;
  results: Trial[];
  pagination: TrialSearchPagination;
  /**
   * Trials the user has actively "pinned" to ask about — drives both the
   * card's persistent blue highlight AND the composer's "Re: <trial>"
   * pills (one per id). Multi-select, capped at MAX_SELECTED_TRIALS so the
   * pill row stays usable; toggled on/off by clicking a card. Comparison
   * questions across multiple selected trials are a future step — for now
   * this just keeps every selected trial visibly scoped in the composer.
   */
  selectedTrialIds?: string[];
  /**
   * Trials currently being asked about — scoped to the *current chat run*
   * (set when a preset "Ask TrialChat" question is sent, cleared by
   * TrialPanel.tsx ~1.5s after `thread.isRunning` flips back to false).
   * Purely cosmetic: drives a distinct pulse highlight on the card and,
   * while set, dims/locks every other (non-selected) card in the panel so
   * the user can see at a glance which trial the in-flight answer is
   * about. Independent from `selectedTrialIds` — being asked about does
   * not add/remove a trial from the persistent multi-select or its
   * composer pill.
   */
  askedTrialIds?: string[];
  status: TrialSearchStatus;
  error?: string;
  updatedAt?: string;
  /**
   * Fired alongside a successful `source: "panel"` refine/sort/page (never
   * a brand-new search, never a Chat-driven one) — purely a transient UI
   * signal for TrialPanel.tsx to show a short-lived "Filters updated" /
   * "N results" badge next to the Panel header (see
   * components/ui/TransientBadge.tsx + hooks/useTransientToast.ts). A
   * fresh object identity each time (not just a boolean) is what lets a
   * consumer's `useEffect` re-fire even if the same kind of change
   * happens twice in a row. Deliberately excluded from
   * `PersistedTrialSearch` below — restoring a thread should never
   * resurface a stale "updated!" toast from a previous session.
   */
  lastChangeEvent?: { id: string; source: TrialSearchSource; kind: "new" | "refine" | "sort" | "page" };
};

export type TrialSearchSource = "chat" | "panel";

export const DEFAULT_PAGE_SIZE = 10;
export const MAX_SELECTED_TRIALS = 5;

export function createIdleTrialSearch(): TrialSearchState {
  return {
    id: "idle",
    criteria: {},
    results: [],
    pagination: {
      page: 1,
      pageSize: DEFAULT_PAGE_SIZE,
      total: 0,
      hasNextPage: false,
    },
    status: "idle",
  };
}

export function createSearchId(): string {
  return `search_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Thread-scoped persistence shape for the Trial Panel's active search.
 *
 * Written directly into the LangGraph thread's checkpoint (via
 * `client.threads.updateState(threadId, { values: { activeTrialSearch } })`
 * — see contexts/TrialSearchContext.tsx's `persistenceAdapter` prop) so it
 * survives thread switches/reloads without depending on a chat turn ever
 * running. Deliberately excludes:
 *   - `id` — regenerated on restore; it's just an internal React key, not
 *     meaningful across sessions.
 *   - `askedTrialIds` — run-scoped "being asked about" pulse state, never
 *     meaningful to persist.
 *   - `error` — a stale error from a prior session shouldn't resurface.
 *
 * Chat stages this same complete payload for each run. Model-only trimming
 * happens inside the agent, so a run cannot erase the Panel's result list.
 */
export type PersistedTrialSearch = {
  lastAppliedToolCallId?: string;
  criteria: TrialSearchCriteria;
  sort?: TrialSearchSort;
  results: Trial[];
  pagination: TrialSearchPagination;
  selectedTrialIds?: string[];
  status: TrialSearchStatus;
  updatedAt?: string;
};

export function toPersistedTrialSearch(search: TrialSearchState): PersistedTrialSearch {
  return {
    lastAppliedToolCallId: search.lastAppliedToolCallId,
    criteria: search.criteria,
    sort: search.sort,
    results: search.results,
    pagination: search.pagination,
    selectedTrialIds: search.selectedTrialIds,
    status: search.status,
    updatedAt: search.updatedAt,
  };
}

/**
 * Restores a `TrialSearchState` from a persisted (or bridge-written)
 * payload. Tolerant of the bridge's alternate shape (`selectedTrials` as
 * full `Trial[]` instead of `selectedTrialIds`) since both writers share
 * the same graph-state key. A search that was mid-flight when the
 * checkpoint was written (`status: "searching" | "loading-more"`) is
 * coerced to `"success"` (if it has results) or the idle state (if not) —
 * restoring a thread should never resurrect a spinner nothing is driving.
 */
export function fromPersistedTrialSearch(
  raw:
    | (Partial<PersistedTrialSearch> & {
        selectedTrials?: Array<{ id?: string }>;
      })
    | undefined
): TrialSearchState {
  if (!raw || !raw.criteria) return createIdleTrialSearch();

  const selectedTrialIds =
    raw.selectedTrialIds ??
    raw.selectedTrials?.map((t) => t.id).filter((id): id is string => Boolean(id));

  const hasResults = Boolean(raw.results?.length);
  const status: TrialSearchStatus =
    raw.status === "searching" || raw.status === "loading-more"
      ? hasResults
        ? "success"
        : "idle"
      : raw.status ?? (hasResults ? "success" : "idle");

  return {
    id: createSearchId(),
    lastAppliedToolCallId: raw.lastAppliedToolCallId,
    criteria: raw.criteria,
    sort: raw.sort,
    results: raw.results ?? [],
    pagination:
      raw.pagination ?? {
        page: 1,
        pageSize: DEFAULT_PAGE_SIZE,
        total: raw.results?.length ?? 0,
        hasNextPage: false,
      },
    selectedTrialIds: selectedTrialIds?.length ? selectedTrialIds : undefined,
    status,
    updatedAt: raw.updatedAt,
  };
}
