"use client";
import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { useAui, useAuiState } from "@assistant-ui/react";
import type { ThreadContextScope } from "@/lib/bookmarks";
import type { Trial } from "@/lib/types/trialSearch";
import { TrialCard } from "@/components/assistant-ui/TrialCard";
import { TrialPanelShell } from "@/components/assistant-ui/TrialPanelShell";
import { TrialDetailsSheet } from "@/components/assistant-ui/TrialDetailsSheet";

export type TrialSnapshot = Exclude<ThreadContextScope, { type: "trial_search" }>;

/**
 * A scoped conversation's fixed trial set, rendered like the regular Trial
 * Panel (same cards, same details sheet, same Ask presets) but read-only:
 * no bookmark toggles, search controls, pagination, or "Your situation"
 * (snapshots carry no search criteria/match reports). Details come only
 * from the saved snapshot — never re-fetched.
 */
export function BookmarkSnapshotPanel({ scope, headerActions, isFullscreen, onToggleFullscreen, onAsk }: {
  scope: TrialSnapshot;
  onClose?: () => void;
  headerActions?: ReactNode;
  isFullscreen?: boolean;
  onToggleFullscreen?: () => void;
  /** Lets the parent surface Chat (e.g. leave Trial fullscreen) when a question is sent. */
  onAsk?: (question: string) => void;
}) {
  const aui = useAui();
  const isRunning = useAuiState((s) => s.thread.isRunning);
  const trialsById = new Map(scope.trials.map((t) => [t.id, t]));
  const trials: Trial[] = scope.trialIds.map((id) => trialsById.get(id) ?? { id, title: id });
  const [detailId, setDetailId] = useState<string>();
  const [askedIds, setAskedIds] = useState<string[]>([]);

  // Same "being asked" pulse as the regular panel, cleared shortly after the run ends.
  const wasRunningRef = useRef(false);
  useEffect(() => {
    if (wasRunningRef.current && !isRunning) {
      const t = setTimeout(() => setAskedIds([]), 1500);
      wasRunningRef.current = isRunning;
      return () => clearTimeout(t);
    }
    wasRunningRef.current = isRunning;
  }, [isRunning]);

  const ask = (id: string | undefined, question: string) => {
    if (id) setAskedIds((ids) => (ids.includes(id) ? ids : [...ids, id]));
    onAsk?.(question);
    aui.thread.append(question);
  };

  const detailIndex = detailId ? trials.findIndex((t) => t.id === detailId) : -1;
  const detailTrial = detailIndex >= 0 ? trials[detailIndex] : undefined;
  const prevId = detailIndex > 0 ? trials[detailIndex - 1].id : undefined;
  const nextId = detailIndex >= 0 ? trials[detailIndex + 1]?.id : undefined;
  const statusVaries = new Set(trials.map((t) => t.recruitment_status?.toLowerCase())).size > 1;
  const date = new Date(scope.capturedAt).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });

  return (
    <div className="relative w-full h-full">
      <TrialPanelShell
        title={`${scope.trialIds.length} ${scope.type === "bookmark_full_snapshot" ? "bookmarked" : "selected"} ${scope.trialIds.length === 1 ? "trial" : "trials"}`}
        ariaLabel="Trial Panel"
        askPlaceholder="Ask about trials…"
        count={0}
        isFullscreen={isFullscreen}
        onToggleFullscreen={onToggleFullscreen}
        headerActions={headerActions}
        description={<div className="space-y-1 text-xs text-slate-500 dark:text-slate-400">
          <p>{scope.trialIds.length} {scope.trialIds.length === 1 ? "trial" : "trials"} in this conversation</p>
          <p>Snapshot from {date}</p>
          <p>These are the trials included when this conversation started.</p>
          <p>Trial details reflect what was saved at that time and are not refreshed.</p>
        </div>}
      >
        <div className="flex flex-col gap-3 pt-4 pb-4">
          {trials.map((trial, index) => {
            const id = trial.id!;
            const saved = trialsById.has(id);
            return (
              <div key={id}>
                {!saved && <p role="status" className="pt-3 text-xs text-slate-500">No saved details for this trial.</p>}
                <TrialCard
                  mode="bookmark-snapshot"
                  trial={trial}
                  index={index}
                  selected={false}
                  asked={askedIds.includes(id)}
                  locked={isRunning}
                  onToggleSelect={() => setDetailId(id)}
                  onAsked={() => undefined}
                  onAsk={(question) => ask(id, question)}
                  onOpenDetails={() => setDetailId(id)}
                  showStatus={statusVaries}
                />
              </div>
            );
          })}
        </div>
      </TrialPanelShell>
      <TrialDetailsSheet
        trial={detailTrial}
        open={!!detailTrial}
        onClose={() => setDetailId(undefined)}
        askDisabled={isRunning}
        position={detailIndex >= 0 ? { index: detailIndex, total: trials.length } : undefined}
        onPrev={prevId ? () => setDetailId(prevId) : undefined}
        onNext={nextId ? () => setDetailId(nextId) : undefined}
        onAsk={(question) => ask(detailTrial?.id, question)}
        backLabel="Back to trials"
        showBookmark={false}
      />
    </div>
  );
}
