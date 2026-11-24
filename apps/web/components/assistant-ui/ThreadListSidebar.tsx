"use client";

import { ThreadListPrimitive, ThreadListItemPrimitive, useAuiState } from "@assistant-ui/react";
import { Plus, Trash2 } from "lucide-react";
import { Tooltip } from "@/components/ui/Tooltip";

/**
 * "New Search" + conversation history sidebar, built on assistant-ui's native
 * ThreadListPrimitive (no custom thread-fetching logic here — all the data
 * plumbing lives in lib/threadListAdapter.ts, wired in via
 * `unstable_threadListAdapter` on useLangGraphRuntime in AssistantPanel).
 */
export function ThreadListSidebar({ paddingX = "" }: {
  /**
   * Horizontal inset applied to the "New Search" button and *inside* the
   * scroll area (rather than by the caller around this component), so the
   * scrollbar sits flush against the container's right edge.
   */
  paddingX?: string;
}) {
  return (
    <ThreadListPrimitive.Root className="flex h-full w-full flex-col gap-2 overflow-hidden">
      <div className={`shrink-0 flex ${paddingX}`}>
      <ThreadListPrimitive.New asChild>
        <button className="flex flex-1 items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 pl-[11px] pr-3 py-1.5 text-[13px] font-medium text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors">
          <Plus className="w-3.5 h-3.5" strokeWidth={2.25} />
          New Search
        </button>
      </ThreadListPrimitive.New>
      </div>

      <div className={`flex-1 min-h-0 overflow-y-auto sidebar-scrollbar flex flex-col gap-1 ${paddingX}`}>
        <ThreadListPrimitive.Items
          components={{
            ThreadListItem: ThreadListItem,
          }}
        />
      </div>
    </ThreadListPrimitive.Root>
  );
}

function ThreadListItem() {
  // `custom` is whatever `createThreadListAdapter`'s list()/fetch() (see
  // lib/threadListAdapter.ts) attached to this thread's metadata —
  // `trialCount` is read straight off the thread's own LangGraph
  // checkpoint `values.activeTrialSearch`, no extra per-thread request.
  const trialCount = useAuiState((s) => s.threadListItem.custom?.trialCount) as
    | number
    | undefined;
  const scopeCount = useAuiState((s) => s.threadListItem.custom?.scopeCount) as number | undefined;
  const scopeType = useAuiState((s) => s.threadListItem.custom?.scopeType);
  const title = useAuiState((s) => s.threadListItem.title);
  const id = useAuiState((s) => s.threadListItem.id);
  // The runtime uses switch generations so rapid clicks select the latest
  // target. Keep every row available while its trial state is loading.
  const mainThreadId = useAuiState((s) => s.threads.mainThreadId);
  const isActive = mainThreadId === id;

  // One secondary line instead of a right-hand badge, so the title gets
  // the full row width.
  const meta = scopeCount
    ? `${scopeCount} ${scopeType === "bookmark_full_snapshot" ? "bookmarked" : "selected"} ${scopeCount === 1 ? "trial" : "trials"}`
    : trialCount
    ? `${trialCount} trial${trialCount === 1 ? "" : "s"} found`
    : null;

  return (
    <ThreadListItemPrimitive.Root
      className={`group relative rounded-xl text-sm transition-colors ${
        isActive
          ? "bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-white"
          : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/60"
      } cursor-pointer`}
    >
      <ThreadListItemPrimitive.Trigger className="block w-full min-w-0 text-left px-3 py-2.5 [@media(hover:none)]:pr-10">
        <span className="line-clamp-2 leading-snug" title={title || "New Search"}>
          <ThreadListItemPrimitive.Title fallback="New Search" />
        </span>
        {meta && (
          <span className="block mt-0.5 text-xs font-medium text-blue-600 dark:text-blue-400 tabular-nums">{meta}</span>
        )}
      </ThreadListItemPrimitive.Trigger>

      {/* Delete floats over the row's right end instead of reserving width:
          revealed on hover/focus (with a fade so it doesn't collide with the
          title); always visible on touch devices, which have no hover. */}
      <div className="absolute inset-y-0 right-0 flex items-start pt-1.5 pr-1.5 pl-6 rounded-r-xl opacity-0 group-hover:opacity-100 focus-within:opacity-100 [@media(hover:none)]:opacity-100 transition-opacity pointer-events-none group-hover:pointer-events-auto focus-within:pointer-events-auto [@media(hover:none)]:pointer-events-auto bg-gradient-to-l from-slate-100 via-slate-100 dark:from-slate-800 dark:via-slate-800 to-transparent">
        <Tooltip label="Delete conversation">
          <ThreadListItemPrimitive.Delete asChild>
            <button
              aria-label="Delete conversation"
              className="shrink-0 rounded-lg p-1.5 text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-500/10 transition-colors disabled:pointer-events-none"
            >
              <Trash2 className="w-3.5 h-3.5" strokeWidth={2} />
            </button>
          </ThreadListItemPrimitive.Delete>
        </Tooltip>
      </div>
    </ThreadListItemPrimitive.Root>
  );
}
