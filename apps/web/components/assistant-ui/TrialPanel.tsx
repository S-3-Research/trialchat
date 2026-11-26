"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { useAui, useAuiState } from "@assistant-ui/react";
import {
  PanelRight,
  Pencil,
  X,
} from "lucide-react";
import { useTrialSearch } from "@/contexts/TrialSearchContext";
import type { TrialSearchState } from "@/lib/types/trialSearch";
import { TrialPanelShell, PANEL_PADDING_X } from "./TrialPanelShell";
import { TrialCard, TrialListSkeleton, toTitleCase } from "./TrialCard";
import { usePendingChatTrialSearch } from "./TrialSearchChatBridge";
import { ScrollRow } from "@/components/ui/ScrollRow";
import { TrialSearchStartForm } from "./TrialSearchStartForm";
import { TrialDetailsSheet } from "./TrialDetailsSheet";
import { routedMessage } from "@/lib/agentRoute";
import { Tooltip } from "@/components/ui/Tooltip";
import { TransientBadge } from "@/components/ui/TransientBadge";

/**
 * Trial Panel is now the persistent, always-docked main surface (chat is
 * the secondary, collapsible column — see AssistantPanel.tsx, which owns
 * the chat column's width constants). It always takes the remaining flex
 * space, so there are no width constants to export here anymore.

/**
 * Single source of truth for the panel's horizontal padding (header,
 * criteria row, and the scrollable trial list all share this so they stay
 * visually aligned) — change this one value to adjust the panel's left/
 * right inset instead of hunting down each `px-5` individually.
 */


/**
 * Persistent, collapsible right-side "Trial Panel" — the structured
 * counterpart to the left chat-history sidebar. Reads/writes the shared
 * `activeTrialSearch` state via the Search Controller
 * (contexts/TrialSearchContext.tsx). All structured interactions here
 * (new search, filters, sort, load-more, select) call the controller
 * directly and never generate a synthetic Chat message or go through the
 * LLM (spec section 5/10).
 */

/**
 * Combines the active-search criteria chips and the single "Edit filters"
 * text action into one row. Previously this was two separate blocks (a
 * chip row, then a New Search / Refine Filters button pair below) — the
 * spec's core distinction (new search identity vs. patch-in-place) is a
 * *state-layer* concern, not something the UI needs to force the user to
 * choose up front: `TrialSearchModal` already receives a `mode`, so this
 * component just picks `"new"` when there's no active search yet and
 * `"refine"` once one exists, and exposes a single, unified entry point.
 *
 * The chips stay on one line however many filters are active: the row
 * scrolls sideways and fades at whichever edge has more chips behind it.
 */

function buildCriteriaChips(search: TrialSearchState): string[] {
  const c = search.criteria;
  const chips: string[] = [];
  if (c.conditions?.length) chips.push(c.conditions.join(", "));
  const loc = [c.city, c.state, c.zipcode].filter(Boolean).join(", ");
  if (loc) chips.push(c.pref_distance ? `${loc} · \u2264${c.pref_distance} mi` : loc);
  if (c.recruitingStatus === "recruiting") chips.push("Recruiting");
  else if (c.recruitingStatus === "not_recruiting") chips.push("Not yet recruiting / by invitation");
  if (c.intervention_types?.length) chips.push(c.intervention_types.join(" / "));
  if (c.sex && c.sex !== "all") chips.push(c.sex);
  if (c.age !== undefined) chips.push(`Age ${c.age}`);
  else if (c.min_age !== undefined || c.max_age !== undefined) {
    chips.push(`Age ${c.min_age ?? "0"}–${c.max_age ?? "∞"}`);
  }
  return chips;
}

function CriteriaRow({ onEdit, onCancel, editing }: { onEdit: () => void; onCancel: () => void; editing: boolean }) {
  const { search } = useTrialSearch();
  const chips = buildCriteriaChips(search);
  // Edited filters call the trial-search API directly and save straight
  // into the thread's checkpoint (contexts/TrialSearchContext.tsx), which
  // conflicts with a chat run holding the same checkpoint locked — the
  // save then gets rejected with a 409 "Thread is busy" (retried with
  // backoff, but still a confusing few-seconds-delayed save). Simplest
  // fix: don't let the user open the editor mid-run at all.
  const isRunning = useAuiState((s) => s.thread.isRunning);

  return (
    <>
      {/*
       * Two-column layout — chip column wraps freely on its own, "Edit
       * filters"/"Cancel" sits in a fixed right column, so a long/wrapping
       * set of criteria chips never pushes or reflows the button's
       * position. While editing, this same slot swaps to a "Cancel" link
       * (same style/position) rather than the form's own Apply button row
       * growing a second pinned-to-the-bottom button — keeps the control
       * that opened edit mode as the one place to back out of it too.
       */}
      <div className="grid grid-cols-[1fr_auto] items-center gap-3 mt-1">
        <ScrollRow className="gap-1.5">
          {chips.map((chip) => (
            <span
              key={chip}
              title={chip}
              className="text-xs px-2 py-1 rounded-full border border-blue-200 dark:border-blue-500/40 bg-blue-50/60 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300 max-w-[14rem] truncate"
            >
              {toTitleCase(chip)}
            </span>
          ))}
        </ScrollRow>
        {editing ? (
          <button
            type="button"
            onClick={onCancel}
            className="shrink-0 flex items-center pr-2 gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
          >
            <X className="w-3 h-3" strokeWidth={2} />
            Cancel
          </button>
        ) : (
          <button
            type="button"
            onClick={onEdit}
            disabled={isRunning}
            title={isRunning ? "Wait for the current chat response to finish" : undefined}
            className="shrink-0 flex items-center pr-2 gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:no-underline"
          >
            <Pencil className="w-3 h-3" strokeWidth={2} />
            Edit filters
          </button>
        )}
      </div>
    </>
  );
}

function EmptyState() {
  const { search, updateTrialSearch } = useTrialSearch();
  return (
    <div className="mt-4 rounded-xl border border-dashed border-slate-200 dark:border-slate-700 px-4 py-4 text-sm text-slate-500 dark:text-slate-400 animate-trial-card-enter">
      <p className="mb-3">No trials match all current criteria.</p>
      <div className="flex flex-col gap-2">
        {search.criteria.pref_distance !== undefined && (
          <button
            type="button"
            onClick={() =>
              updateTrialSearch(
                { pref_distance: (search.criteria.pref_distance ?? 25) + 25 },
                "panel"
              )
            }
            className="text-left text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
          >
            Increase distance to {(search.criteria.pref_distance ?? 25) + 25} mi
          </button>
        )}
        {search.criteria.recruitingStatus === "recruiting" && (
          <button
            type="button"
            onClick={() => updateTrialSearch({ recruitingStatus: "all" }, "panel")}
            className="text-left text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
          >
            Include active, not recruiting
          </button>
        )}
        {search.criteria.intervention_types?.length ? (
          <button
            type="button"
            onClick={() => updateTrialSearch({ intervention_types: undefined }, "panel")}
            className="text-left text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
          >
            Clear intervention type filter
          </button>
        ) : null}
      </div>
    </div>
  );
}

/**
 * Shown by `TrialPanel` while `isHydrating` is true (fetch of the selected
 * thread's persisted Trial Panel state, see AssistantPanel.tsx) — a header + a couple of
 * card-shaped shimmer placeholders, matching the real layout's rough
 * proportions closely enough that the swap-in doesn't visibly jump.
 */
function TrialPanelSkeleton() {
  return (
    <div className="w-full h-full flex flex-col pt-6 pb-6 min-w-0">
      <div className={`flex items-center justify-between mb-3 shrink-0 ${PANEL_PADDING_X}`}>
        <span className="text-lg leading-7 font-semibold text-slate-900 dark:text-white">
          Trial Panel
        </span>
      </div>
      <div className={`shrink-0 pb-3 ${PANEL_PADDING_X}`}>
        <div className="animate-pulse h-8 w-full rounded-xl bg-slate-100 dark:bg-slate-800/60" />
      </div>
      <div className={`flex-1 min-h-0 overflow-hidden ${PANEL_PADDING_X} pt-4`}>
        <TrialListSkeleton count={3} />
      </div>
    </div>
  );
}

/**
 * Debounces a loading flag for display: turns on only after `delay` ms (so
 * fast responses never flash a skeleton) and, once on, stays on for at least
 * `minVisible` ms (so a skeleton never blinks for a single frame).
 */
function useDelayedFlag(on: boolean, delay = 150, minVisible = 300): boolean {
  const [shown, setShown] = useState(false);
  const shownAtRef = useRef(0);
  useEffect(() => {
    if (on === shown) return;
    const wait = on ? delay : Math.max(0, minVisible - (Date.now() - shownAtRef.current));
    const t = setTimeout(() => {
      if (on) shownAtRef.current = Date.now();
      setShown(on);
    }, wait);
    return () => clearTimeout(t);
  }, [on, shown, delay, minVisible]);
  return shown;
}

export function TrialPanel({ onAsk, headerActions, isFullscreen, onToggleFullscreen }: { onAsk?: (question: string) => void; headerActions?: ReactNode; isFullscreen?: boolean; onToggleFullscreen?: () => void }) {
  const aui = useAui();
  const remoteId = useAuiState((s) => s.optional.threadListItem?.remoteId);
  const {
    search,
    threadKey,
    isHydrating,
    loadNextTrialSearchPage,
    toggleTrialSelection,
    markTrialAsked,
    clearAskedTrials,
    panelToast,
    showPanelToast,
    updateTrialSearch,
  } = useTrialSearch();

  // Single subscription for the whole panel (not one per card) — the
  // "locked" state (dim + disable every card not currently being asked
  // about) is derived from the thread's run state, and clearing the
  // "being asked" set is delayed ~1.5s after the run finishes so the
  // amber pulse + dimming don't vanish the instant the answer streams in.
  const isRunning = useAuiState((s) => s.thread.isRunning);
  const wasRunningRef = useRef(false);
  useEffect(() => {
    if (wasRunningRef.current && !isRunning) {
      const t = setTimeout(clearAskedTrials, 1500);
      wasRunningRef.current = isRunning;
      return () => clearTimeout(t);
    }
    wasRunningRef.current = isRunning;
  }, [isRunning, clearAskedTrials]);

  // Edit-filters re-uses the same start form used for brand-new searches,
  // pre-filled with the active criteria, in place of the trial list — see
  // TrialSearchStartForm.tsx's `mode` prop.
  const [editingFilters, setEditingFilters] = useState(false);

  // One loading state for both search sources: a Panel/API search
  // (`status === "searching"`) and a Chat `trial_search` tool call that is
  // still running (its result only reaches `search` once it completes).
  // Whenever the result set is about to be replaced (new search, refine,
  // sort — from either source) the list is swapped for skeleton cards.
  // Dimmed cards are reserved for "Chat is answering, results unchanged"
  // (see `locked` on TrialCard), so the two states never look alike.
  const pendingChatSearch = usePendingChatTrialSearch();
  const searchBusy = search.status === "searching" || pendingChatSearch;
  const showSkeleton = useDelayedFlag(searchBusy && !editingFilters);

  // Short-lived "Filters updated" confirmation next to the header — fires
  // off `search.lastChangeEvent` (set only for a successful Panel-sourced
  // refine/page, never a brand-new search or a Chat-sourced one; see
  // TrialSearchContext.tsx's `runSearch`). Keyed by `lastChangeEvent.id` so
  // this effect only re-fires on an actual new event, not every render.
  // Shares its toast state with bookmark/unbookmark confirmations (see
  // `panelToast`'s doc comment on TrialSearchApi) so both land in this
  // same header slot instead of the bookmark one floating next to
  // whichever card/button triggered it.
  const toast = panelToast;
  const show = showPanelToast;
  const lastShownChangeIdRef = useRef<string | undefined>(undefined);

  // Details sheet: the open trial lives in the URL (?trial=NCT…) so Back
  // closes it and the link is shareable. Uses the History API directly
  // (Next's app router keeps in sync with it) rather than useSearchParams,
  // which would require a Suspense boundary around the panel.
  const [detailId, setDetailId] = useState<string | null>(null);
  const pushedDetailRef = useRef(false);
  useEffect(() => {
    const sync = () => {
      const id = new URLSearchParams(window.location.search).get("trial");
      setDetailId(id);
      if (!id) pushedDetailRef.current = false;
    };
    sync();
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);
  // `replace` (stepping to the previous/next trial inside the sheet) swaps
  // the URL in place so Back still returns to the list in one step.
  const openDetails = useCallback((id: string, replace = false) => {
    const url = new URL(window.location.href);
    url.searchParams.set("trial", id);
    if (replace) {
      window.history.replaceState(window.history.state, "", url);
    } else {
      window.history.pushState(window.history.state, "", url);
      pushedDetailRef.current = true;
    }
    setDetailId(id);
  }, []);
  // "Next" on the last loaded result fetches the next page, then advances
  // once it arrives: holds the index we were on when that was requested.
  const advanceFromRef = useRef<number | null>(null);
  // Set when the details sheet's Next triggers a page load (see the
  // `lastChangeEvent` effect below); cleared by the list's own Load more.
  const pageFromSheetRef = useRef(false);
  useEffect(() => {
    const from = advanceFromRef.current;
    if (from === null) return;
    const next = search.results[from + 1];
    if (next?.id) {
      advanceFromRef.current = null;
      openDetails(next.id, true);
    } else if (search.status !== "loading-more" && search.status !== "success") {
      advanceFromRef.current = null; // the page failed to load
    }
  }, [search.results, search.status, openDetails]);
  const closeDetails = useCallback(() => {
    if (pushedDetailRef.current) {
      // Clear synchronously: `history.back()` is async, and a second close
      // before its popstate (e.g. two effects reacting to one new search)
      // must not go back a second time and leave the page.
      pushedDetailRef.current = false;
      setDetailId(null);
      window.history.back();
      return;
    }
    const url = new URL(window.location.href);
    url.searchParams.delete("trial");
    window.history.replaceState(window.history.state, "", url);
    setDetailId(null);
  }, []);

  // Filling in a missing detail from the details sheet re-runs the search.
  // If the trial still matches, the sheet stays open and its "Your
  // situation" rows show the new verdict. If not, it's no longer in the
  // results: close the sheet and say why (deferred so it replaces the
  // generic "Filters updated" toast fired by the same search).
  const recheckRef = useRef<{ id: string; started: boolean } | null>(null);
  const [rechecking, setRechecking] = useState(false);
  useEffect(() => {
    const pending = recheckRef.current;
    if (!pending) return;
    // Ignore the render where criteria changed but the search hasn't started.
    if (search.status === "searching") {
      pending.started = true;
      return;
    }
    if (!pending.started) return;
    const id = pending.id;
    recheckRef.current = null;
    setRechecking(false);
    if (search.status !== "success") return;
    if (!search.results.some((t) => t.id === id)) {
      closeDetails();
      setTimeout(() => showPanelToast("That trial isn't a match for your details", "info"), 0);
    }
  }, [search.status, search.results, closeDetails, showPanelToast]);

  // A new result set (new or refined search, from Chat or the Panel)
  // replaces the list under the details sheet: go back to the cards as
  // soon as that search starts, so its skeleton and the new list are
  // visible — even if the open trial is still among the new results.
  // Paging ("loading-more", e.g. the sheet's own Next) and the sheet's
  // recheck flow above keep it open.
  const wasBusyRef = useRef(searchBusy);
  useEffect(() => {
    const started = searchBusy && !wasBusyRef.current;
    wasBusyRef.current = searchBusy;
    if (started && detailId && !recheckRef.current) closeDetails();
  }, [searchBusy, detailId, closeDetails]);

  // Fallback for a result set that lands without a visible "searching"
  // phase (e.g. a Chat tool result arriving in one update). Thread
  // switches/hydration only set a new baseline, so a shared ?trial= link
  // still opens its sheet.
  const resultSetKey = `${search.id}:${search.lastAppliedToolCallId ?? ""}`;
  const resultSetRef = useRef({ threadKey, key: resultSetKey });
  useEffect(() => {
    const prev = resultSetRef.current;
    resultSetRef.current = { threadKey, key: resultSetKey };
    if (isHydrating || prev.threadKey !== threadKey || prev.key === resultSetKey) return;
    if (detailId && !recheckRef.current) closeDetails();
  }, [resultSetKey, threadKey, isHydrating, detailId, closeDetails]);

  // The open trial is no longer in the settled results: also drop its
  // stale ?trial= from the URL (the sheet itself already hides).
  useEffect(() => {
    if (isHydrating || rechecking || search.status !== "success" || !detailId) return;
    if (!search.results.some((t) => t.id === detailId)) closeDetails();
  }, [isHydrating, rechecking, search.status, search.results, detailId, closeDetails]);
  useEffect(() => {
    const event = search.lastChangeEvent;
    if (!event || event.id === lastShownChangeIdRef.current) return;
    lastShownChangeIdRef.current = event.id;
    // Paging from the list needs no confirmation: the new cards and the
    // footer's "Showing X of Y" show it. Paging from the details sheet's
    // Next does, since the sheet covers the list (it renders this same
    // toast in its own header).
    if (event.kind === "page") {
      if (pageFromSheetRef.current) {
        pageFromSheetRef.current = false;
        show(`Showing ${search.results.length} of ${search.pagination.total} trials`, "info");
      }
      return;
    }
    show(`Filters updated \u00b7 ${search.pagination.total} match${search.pagination.total === 1 ? "" : "es"}`);
  }, [search.lastChangeEvent, search.pagination.total, search.results.length, show]);

  // Bring the next page's placeholders into view as soon as they appear.
  // They replace the "Load more" footer at the very bottom of the list,
  // so without this they can land just below the visible area (seen on
  // iPad, where the footer's removal also shifted the list down).
  const loadingMoreRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (search.status !== "loading-more") return;
    const frame = requestAnimationFrame(() => {
      const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      loadingMoreRef.current?.firstElementChild?.firstElementChild?.scrollIntoView({ block: "nearest", behavior: reduceMotion ? "auto" : "smooth" });
    });
    return () => cancelAnimationFrame(frame);
  }, [search.status]);

  // Keep the previous thread's cards hidden while fetching this checkpoint.
  if (isHydrating) return <TrialPanelSkeleton />;

  const { results, pagination, status } = search;
  // Pins/unpins a trial as Chat context. When pinning, also bring Chat into
  // view (mobile sheet / out of Trial-fullscreen) so the user can type.
  const selectForChat = (id: string) => {
    if (!(search.selectedTrialIds ?? []).includes(id)) onAsk?.("");
    toggleTrialSelection(id);
  };
  const detailIndex = detailId ? results.findIndex((t) => t.id === detailId) : -1;
  const detailTrial = detailIndex >= 0 ? results[detailIndex] : undefined;
  const prevId = detailIndex > 0 ? results[detailIndex - 1].id : undefined;
  const nextId = detailIndex >= 0 ? results[detailIndex + 1]?.id : undefined;
  const canLoadNext = detailIndex === results.length - 1 && pagination.hasNextPage && status === "success";
  // Only label a row's recruitment status when it tells results apart.
  const statusVaries = new Set(results.map((t) => t.recruitment_status?.toLowerCase())).size > 1;

  // TrialSearchStartForm manages its own internal scroll region (so its
  // CTA footer can stay pinned outside of it) — whenever it's the thing
  // being rendered (brand-new idle search, or refine/edit-filters mode),
  // tell the shell to skip its own scroll container/fade so the two
  // don't nest and double up the fade band at the shared edge.
  const showingStartForm = (status === "idle" && !showSkeleton) || editingFilters;

  // The heading states what the panel currently shows (and carries the
  // result count itself, so no separate count badge).
  const total = pagination.total;
  const panelTitle = editingFilters
    ? "Edit filters"
    : searchBusy || showSkeleton
    ? "Searching\u2026"
    : status === "idle"
    ? "Find trials"
    : status === "error"
    ? "Couldn't load trials"
    : total > 0
    ? `${total} matching ${total === 1 ? "trial" : "trials"}`
    : "No matching trials";

  return (
    <div className="relative w-full h-full">
    <TrialPanelShell title={panelTitle} ariaLabel="Trial Panel" count={0} isFullscreen={isFullscreen} onToggleFullscreen={onToggleFullscreen} headerActions={headerActions} statusBadge={<TransientBadge toast={toast} />} description={status !== "idle" ? <CriteriaRow onEdit={() => setEditingFilters(true)} onCancel={() => setEditingFilters(false)} editing={editingFilters} /> : undefined} selfScrollingBody={showingStartForm} scrollResetKey={showSkeleton}>
          {/*
           * Both TrialSearchStartForm usages below explicitly give it a
           * `h-full` wrapper — the form's own root uses `h-full flex
           * flex-col` internally to pin its CTA button to the bottom
           * (scrolling only the filter fields above it), which only
           * resolves correctly if its *immediate* parent has a definite
           * height. Without this, the button doesn't truly stay pinned —
           * it just happens to look fixed whenever the content is short
           * enough to not need scrolling in the first place (e.g. a
           * brand-new idle search with no criteria chips row above
           * eating space), and visibly fails once content needs to
           * scroll (e.g. refine/edit-filters mode).
           */}
          {status === "idle" && !showSkeleton && (
            <div
              className={`h-full ${isRunning ? "opacity-40 pointer-events-none transition-opacity" : "transition-opacity"}`}
              aria-busy={isRunning}
            >
              <TrialSearchStartForm onSubmitted={() => onAsk?.("")} />
            </div>
          )}

          {status !== "idle" && editingFilters && (
            <div className="h-full">
              <TrialSearchStartForm
                mode="refine"
                initialCriteria={search.criteria}
                initialSort={search.sort}
                onSubmitted={() => {
                  // Optimistic nudge: `lastChangeEvent` (and therefore the
                  // real "Filters updated" confirmation) only lands after
                  // the refine request's full round-trip resolves, which
                  // made the badge feel sluggish to appear. Showing this
                  // "Updating…" state the instant the user submits closes
                  // that gap — the success effect below overwrites it with
                  // the real message once results land.
                  show("Updating filters…", "info");
                  setEditingFilters(false);
                }}
                onCancel={() => setEditingFilters(false)}
              />
            </div>
          )}

          {!editingFilters && status === "error" && !showSkeleton && (
            <div className="text-sm text-red-600 dark:text-red-400 mt-4 mb-2">
              {search.error ?? "Something went wrong."}
            </div>
          )}

          {!editingFilters && results.length === 0 && status === "success" && !showSkeleton && <EmptyState />}

          {!editingFilters && showSkeleton && (
            <div className="pt-4" aria-busy>
              <span role="status" className="sr-only">Searching trials…</span>
              <TrialListSkeleton />
            </div>
          )}

          {!editingFilters && !showSkeleton && results.length > 0 && (
          <div className="flex flex-col gap-3 pt-4" aria-busy={status === "loading-more"}>
          {results.map((trial, i) => (
            <TrialCard
              key={trial.id ?? i}
              trial={trial}
              index={i}
              selected={(search.selectedTrialIds ?? []).includes(trial.id ?? "")}
              asked={(search.askedTrialIds ?? []).includes(trial.id ?? "")}
              locked={isRunning}
              onToggleSelect={() => trial.id && selectForChat(trial.id)}
              onAsked={() => trial.id && markTrialAsked(trial.id)}
              onAsk={(question, route) => {
                // Lets the parent (AssistantPanel.tsx) expand the
                // collapsed chat column so the user actually sees the
                // streamed answer, instead of it arriving behind a
                // closed panel — falls back to appending directly if no
                // `onAsk` override was supplied (e.g. bookmark snapshot
                // callers that don't need this).
                onAsk?.(question);
                aui.thread.append(routedMessage(question, route));
              }}
              sourceThreadId={remoteId}
              sourceSearchId={search.id}
              onOpenDetails={trial.id ? () => openDetails(trial.id!) : undefined}
              showStatus={statusVaries}
            />
          ))}
          {/* Next page's placeholders sit where its cards will land. */}
          {status === "loading-more" && (
            <div ref={loadingMoreRef}>
              <TrialListSkeleton count={Math.min(3, Math.max(1, (pagination.total || 0) - results.length))} />
            </div>
          )}
          </div>
          )}

          {/*
           * "Load more" lives at the bottom of the scrolling list itself
           * (not a floating footer). While a next-page fetch is in flight
           * the list above shows skeleton cards for it, so this footer
           * steps aside, then swaps back to either the button (more pages
           * left) or the "X of Y shown" summary (no pages left).
           */}
          {!editingFilters && !showSkeleton && results.length > 0 && status === "success" && (
            <div className="flex flex-col items-center gap-2 pt-5 pb-4">
              {pagination.hasNextPage ? (
                <>
                <button
                  type="button"
                  onClick={() => {
                    pageFromSheetRef.current = false;
                    loadNextTrialSearchPage();
                  }}
                  className="text-xs font-semibold px-4 py-2 rounded-full border border-slate-200/80 dark:border-slate-700/70 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 shadow-[0_12px_32px_-8px_rgba(30,41,59,0.12)] dark:shadow-[0_12px_32px_-8px_rgba(0,0,0,0.4)] hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
                >
                  Load more
                </button>
                {pagination.total > results.length && (
                  <span className="text-xs text-slate-400 dark:text-slate-500">
                    Showing {results.length} of {pagination.total} trials
                  </span>
                )}
                </>
              ) : (
                <span className="text-xs text-slate-400 dark:text-slate-500">
                  {results.length} of {pagination.total || results.length} trials
                  shown
                </span>
              )}
            </div>
          )}
    </TrialPanelShell>
    <TrialDetailsSheet
      trial={detailTrial}
      open={!!detailTrial}
      onClose={closeDetails}
      askDisabled={isRunning}
      toast={toast}
      criteria={search.criteria}
      checking={rechecking}
      onUpdateCriteria={(patch) => {
        if (!detailTrial?.id) return;
        recheckRef.current = { id: detailTrial.id, started: false };
        setRechecking(true);
        updateTrialSearch(patch, "panel");
      }}
      position={detailIndex >= 0 ? { index: detailIndex, total: Math.max(pagination.total ?? 0, results.length) } : undefined}
      onPrev={prevId ? () => openDetails(prevId, true) : undefined}
      onNext={
        nextId
          ? () => openDetails(nextId, true)
          : canLoadNext
          ? () => {
              advanceFromRef.current = detailIndex;
              pageFromSheetRef.current = true;
              loadNextTrialSearchPage();
            }
          : undefined
      }
      onAsk={(question, route) => {
        if (detailTrial?.id) markTrialAsked(detailTrial.id);
        onAsk?.(question);
        aui.thread.append(routedMessage(question, route));
      }}
      sourceThreadId={remoteId}
      sourceSearchId={search.id}
    />
    </div>
  );
}

/**
 * Trigger shown when the Trial Panel is collapsed. Unlike most floating
 * controls in this app, this is NOT self-positioned — it's meant to be
 * rendered inside a shared `absolute top-4 right-4 flex items-center gap-2`
 * row alongside the mobile "Find matching trials" CTA icon (see
 * AssistantPanelBody in AssistantPanel.tsx), so a widening "Trials N"
 * label here can never overlap a sibling with its own independent
 * absolute position.
 *
 * Unused now that the Trial Panel is the persistent main surface (it's
 * never collapsed), but kept around (not wired into the layout) in case a
 * future compact/mobile treatment wants it back.
 */
export function TrialPanelTrigger() {
  const { panelOpen, openPanel, search } = useTrialSearch();
  if (panelOpen) return null;
  const count = search.pagination.total;
  return (
    <Tooltip label="Open trial panel">
      <button
        onClick={openPanel}
        aria-label="Open trial panel"
        className="flex items-center justify-center gap-1.5 h-12 px-4 rounded-full bg-white dark:bg-slate-900 border border-slate-200/70 dark:border-slate-700/60 shadow-sm text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors"
      >
        <PanelRight className="w-4 h-4" strokeWidth={2} />
        {count > 0 && (
          <span className="text-sm font-semibold text-blue-600 dark:text-blue-400">
            Trials {count}
          </span>
        )}
      </button>
    </Tooltip>
  );
}
