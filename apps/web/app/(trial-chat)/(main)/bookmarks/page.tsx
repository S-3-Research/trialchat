"use client";
import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ChevronDown, Loader2, Search, X } from "lucide-react";
import { PageShell, PageHeader, FloatingLayer, FloatingBar, btn, btnPrimary, btnSecondary, primaryColors } from "@/components/page/Page";
import { useBookmarks } from "@/hooks/useBookmarks";
import { TrialCard, TrialCardSkeleton } from "@/components/assistant-ui/TrialCard";
import { createScopedThread } from "@/lib/createScopedThread";
import type { TrialBookmark } from "@/lib/bookmarks";

const UNDO_MS = 5000;
const gridCls = "grid grid-cols-1 lg:grid-cols-2 auto-rows-fr gap-4";
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

function savedAgo(iso: string) {
  const seconds = (new Date(iso).getTime() - Date.now()) / 1000;
  if (!Number.isFinite(seconds)) return undefined;
  const rtf = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  const units: [Intl.RelativeTimeFormatUnit, number][] = [["year", 31536000], ["month", 2592000], ["week", 604800], ["day", 86400], ["hour", 3600], ["minute", 60]];
  for (const [unit, size] of units) if (Math.abs(seconds) >= size) return `Saved ${rtf.format(Math.round(seconds / size), unit)}`;
  return "Saved just now";
}

/** Animates list changes (removed card shrinks out, the rest slide into place) where View Transitions are supported. */
function withViewTransition(update: () => void) {
  const doc = document as Document & { startViewTransition?: (cb: () => void) => unknown };
  if (!doc.startViewTransition || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return update();
  doc.startViewTransition(() => flushSync(update));
}

const selectCls = "h-10 w-full appearance-none rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 pl-4 pr-10 text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors";

export default function BookmarksPage() {
  const { bookmarks, ready, error, setBookmarked, restoreBookmark } = useBookmarks();
  const router = useRouter();
  const searchRef = useRef<HTMLInputElement>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [sort, setSort] = useState("newest");
  const [busy, setBusy] = useState<string>();
  const [actionError, setActionError] = useState<string>();
  const [removed, setRemoved] = useState<TrialBookmark>();

  const idsKey = JSON.stringify(bookmarks.map((b) => b.trialId));
  useEffect(() => {
    const ids = JSON.parse(idsKey) as string[];
    setSelected((prev) => prev.filter((id) => ids.includes(id)));
  }, [idsKey]);

  useEffect(() => {
    if (!removed) return;
    const t = setTimeout(() => setRemoved(undefined), UNDO_MS);
    return () => clearTimeout(t);
  }, [removed]);

  // "/" focuses search, Escape clears it.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.key !== "/" || e.metaKey || e.ctrlKey || e.altKey || el?.closest("input, textarea, select, [contenteditable=true]")) return;
      e.preventDefault();
      searchRef.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const start = async (key: string, ids: string[], type: "bookmark_full_snapshot" | "bookmark_picked_snapshot", title: string, question?: string) => {
    if (busy || !ids.length) return;
    setBusy(key); setActionError(undefined);
    try {
      const trials = ids.map((id) => bookmarks.find((b) => b.trialId === id)?.trial).filter((t) => !!t);
      // A card's Ask preset is a complete question → send it on arrival; Compare / Chat-about-all
      // open on the scoped "Try asking" suggestions instead of a non-question prefill.
      const id = await createScopedThread(type, ids, title, trials, question ? { initialPrompt: question, autoSend: true } : {});
      router.push(`/chat?thread=${encodeURIComponent(id)}`);
    } catch { setActionError("Could not create the conversation. Please try again."); setBusy(undefined); }
  };

  const remove = (bookmark: TrialBookmark) => {
    withViewTransition(() => setBookmarked(bookmark.trialId, false));
    setRemoved(bookmark);
  };
  const undo = () => {
    if (!removed) return;
    const bookmark = removed;
    setRemoved(undefined);
    withViewTransition(() => restoreBookmark(bookmark));
  };

  const filtered = !!query || status !== "all";
  const visible = bookmarks.filter((b) => {
    const t = b.trial;
    return `${b.trialId} ${t?.title ?? ""} ${t?.conditions?.join(" ") ?? ""}`.toLowerCase().includes(query.trim().toLowerCase()) && (status === "all" || t?.recruitment_status?.toUpperCase() === "RECRUITING");
  }).sort((a, b) => sort === "title" ? (a.trial?.title ?? a.trialId).localeCompare(b.trial?.title ?? b.trialId) : sort === "oldest" ? a.createdAt.localeCompare(b.createdAt) : b.createdAt.localeCompare(a.createdAt));
  const selectedIds = selected.filter((id) => bookmarks.some((b) => b.trialId === id));
  const allVisibleSelected = visible.length > 0 && visible.every((b) => selectedIds.includes(b.trialId));
  const toggle = (id: string) => setSelected((prev) => prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]);
  const clearFilters = () => { setQuery(""); setStatus("all"); };
  const spinner = (key: string) => busy === key && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />;

  return <PageShell className={selectedIds.length || removed ? "pb-24" : ""}>
    <PageHeader title="Bookmarked Trials" back={{ href: "/chat", label: "Back to chat" }}
      description={ready ? `${plural(bookmarks.length, "saved trial")}${bookmarks.length ? " · Select trials to compare, or chat about all of them." : ""}` : "\u00a0"} />

    {(error || actionError) && <p role="alert" className="mb-4 text-red-600">{error || actionError}</p>}

    {!ready && !error && <div role="status" aria-label="Loading bookmarks" className={gridCls}>
      {Array.from({ length: 4 }, (_, i) => <TrialCardSkeleton key={i} />)}
    </div>}

    {ready && !bookmarks.length && <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-600 p-12 text-center">
      <h2 className="text-xl font-semibold">Keep trials you want to revisit</h2>
      <p className="mt-2 text-slate-500 dark:text-slate-400">Bookmark a trial from your search results. It will appear here across your conversations.</p>
      <Link href="/chat" className="inline-block mt-4 text-blue-600 dark:text-blue-400 hover:underline">Find clinical trials →</Link>
    </div>}

    {ready && !!bookmarks.length && <>
      <div className="mb-6 space-y-3">
      <div className="flex flex-wrap gap-3">
        <div className="relative basis-full sm:basis-0 sm:flex-1 sm:min-w-48">
          <Search aria-hidden className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input ref={searchRef} type="search" aria-label="Search bookmarks" placeholder="Search by title, condition or NCT ID" value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Escape" && query) { e.preventDefault(); setQuery(""); } }}
            className="h-10 w-full rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 pl-10 pr-10 text-sm placeholder:text-slate-400 [&::-webkit-search-cancel-button]:appearance-none" />
          {query
            ? <button type="button" aria-label="Clear search" onClick={() => { setQuery(""); searchRef.current?.focus(); }} className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:hover:text-slate-200 dark:hover:bg-slate-800 transition-colors"><X className="h-4 w-4" /></button>
            : <kbd aria-hidden className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 rounded border border-slate-200 dark:border-slate-700 px-1.5 font-mono text-xs text-slate-400">/</kbd>}
        </div>
        <div className="relative flex-1 sm:flex-none">
          <select aria-label="Filter recruitment status" value={status} onChange={(e) => setStatus(e.target.value)} className={selectCls}><option value="all">All statuses</option><option value="recruiting">Recruiting</option></select>
          <ChevronDown aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
        </div>
        <div className="relative flex-1 sm:flex-none">
          <select aria-label="Sort bookmarks" value={sort} onChange={(e) => setSort(e.target.value)} className={selectCls}><option value="newest">Newest saved</option><option value="oldest">Oldest saved</option><option value="title">Title A–Z</option></select>
          <ChevronDown aria-hidden="true" className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button disabled={!!busy} onClick={() => start("all", bookmarks.map((b) => b.trialId), "bookmark_full_snapshot", `Discuss ${plural(bookmarks.length, "bookmarked trial")}`)}
          className={selectedIds.length ? btnSecondary : btnPrimary}>
          {spinner("all")}{busy === "all" ? "Starting…" : bookmarks.length === 1 ? "Chat about this trial" : `Chat about all ${bookmarks.length}`}
        </button>
        <button disabled={!!busy || !visible.length} className={btnSecondary}
          onClick={() => setSelected((prev) => allVisibleSelected ? prev.filter((id) => !visible.some((b) => b.trialId === id)) : [...new Set([...prev, ...visible.map((b) => b.trialId)])])}>
          {allVisibleSelected ? "Deselect all" : filtered ? `Select ${visible.length} shown` : "Select all"}
        </button>
        {filtered && !!visible.length && <span className="ml-1 text-sm text-slate-500 dark:text-slate-400">Showing {visible.length} of {bookmarks.length}</span>}
      </div>
      </div>

      {!visible.length && <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-600 p-12 text-center">
        <p className="font-medium">No bookmarks match these filters</p>
        <button onClick={clearFilters} className={`${btnSecondary} mt-4`}>Clear filters</button>
      </div>}

      <div className={gridCls}>{visible.map((b, index) => <div key={b.trialId}
        style={{ viewTransitionName: `bookmark-${b.trialId.replace(/[^\w-]/g, "_")}`, viewTransitionClass: "bookmark-card" } as React.CSSProperties}>
        <TrialCard mode="saved" trial={b.trial ?? { id: b.trialId, title: b.trialId }} index={index} savedLabel={savedAgo(b.createdAt)} note={b.trial ? undefined : "No saved details (bookmarked before details were captured)"}
          selected={selectedIds.includes(b.trialId)} asked={busy === `ask:${b.trialId}`} locked={!!busy} onAsked={() => undefined}
          onToggleSelect={() => toggle(b.trialId)}
          onBookmarkToggle={(next) => { if (!next) remove(b); }}
          onAsk={(question) => start(`ask:${b.trialId}`, [b.trialId], "bookmark_picked_snapshot", `${question.startsWith("Explain") ? "Eligibility" : "Summary"}: ${b.trialId}`, question)} />
      </div>)}</div>
    </>}

    <FloatingLayer>
      {removed && <div role="status" className="pointer-events-auto flex max-w-md items-center gap-3 rounded-xl bg-slate-900 dark:bg-slate-100 px-4 py-2.5 text-sm text-white dark:text-slate-900 shadow-lg transition-[opacity,transform] duration-200 ease-out starting:opacity-0 starting:translate-y-2">
        <span className="truncate">Removed “{removed.trial?.title ?? removed.trialId}”</span>
        <button onClick={undo} className="shrink-0 font-semibold text-blue-300 dark:text-blue-600 hover:underline active:scale-[0.97] transition-transform">Undo</button>
      </div>}
      {!!selectedIds.length && <FloatingBar label="Selection actions">
        <span className="text-sm font-medium tabular-nums whitespace-nowrap">{selectedIds.length} selected</span>
        <button onClick={() => setSelected([])} className={`${btn} h-9 px-3 text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800`}>Clear</button>
        <button disabled={!!busy} onClick={() => start("compare", selectedIds, "bookmark_picked_snapshot", `Compare ${plural(selectedIds.length, "selected trial")}`)} className={`${btn} h-9 px-4 ${primaryColors}`}>
          {spinner("compare")}{busy === "compare" ? "Starting…" : selectedIds.length === 1 ? "Chat about selected" : `Compare ${selectedIds.length} trials`}
        </button>
      </FloatingBar>}
    </FloatingLayer>
  </PageShell>;
}
