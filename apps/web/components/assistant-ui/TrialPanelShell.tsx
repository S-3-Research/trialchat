"use client";
import { useEffect, useRef, type ReactNode } from "react";
import { BarScrollIndicator } from "@/components/ui/BarScrollIndicator";
import { PanelRightClose, Maximize2, Minimize2 } from "lucide-react";
import { Tooltip } from "@/components/ui/Tooltip";

// 24px, 32px from xl up (≥1280px, where both panels have room for it).
export const PANEL_PADDING_X = "px-6 xl:px-8";
/** Cancels PANEL_PADDING_X so a child (e.g. a result row) can span the panel edge to edge. */
export const PANEL_BLEED_X = "-mx-6 xl:-mx-8";

/** Shared visual structure; callers own search vs. snapshot behavior. */
export function TrialPanelShell({ title, ariaLabel, count, onClose, isFullscreen, onToggleFullscreen, fullscreenDisabled, headerActions, statusBadge, description, selfScrollingBody, scrollResetKey, children }: {
  title: string;
  /** Stable landmark name for assistive tech when `title` is dynamic (e.g. "9 matching trials"). Defaults to `title`. */
  ariaLabel?: string;
  count: number;
  onClose?: () => void;
  /** Whether this panel is currently the sole visible panel (desktop
   * layoutMode === "trial-full"/"chat-full" — see AssistantPanel.tsx).
   * Only meaningful together with `onToggleFullscreen`. */
  isFullscreen?: boolean;
  /** Toggles this panel between the default dual-panel layout and taking
   * over the whole surface. Rendered as its own Maximize2/Minimize2
   * button. */
  onToggleFullscreen?: () => void;
  /** Renders the same fullscreen button, but disabled (dimmed, no-op) —
   * used by the bookmark snapshot panel, which is always locked to the
   * dual layout, so it keeps the exact same header controls as the
   * regular Trial Panel/Chat pair instead of silently dropping the
   * button (consistency over hiding). */
  fullscreenDisabled?: boolean;
  /** Extra controls rendered to the right of the title (e.g. the Trial
   * Panel's New Search / Search History icon row). Rendered alongside
   * `onClose`/`onToggleFullscreen` if supplied. */
  headerActions?: ReactNode;
  /** A short-lived confirmation pill (see components/ui/TransientBadge.tsx)
   * rendered next to the title — e.g. "Filters updated" after a Panel
   * refine lands, or a bookmark/unbookmark confirmation. */
  statusBadge?: ReactNode;
  description?: ReactNode;
  /** Set when `children` already manages its own scrolling + top/bottom
   * fade (e.g. TrialSearchStartForm, which needs its own internal scroll
   * region so its CTA footer can stay pinned outside of it — see that
   * component's own doc comment). Skips this shell's own scroll
   * container/fade overlays entirely so the two don't nest — a child
   * scroll area within a parent scroll area (both independently faded)
   * otherwise visibly doubles up the fade band at the shared edge. */
  selfScrollingBody?: boolean;
  /** Scrolls the body back to the top whenever this value changes — e.g.
   * when the result list is swapped for its loading skeleton and back. */
  scrollResetKey?: unknown;
  children: ReactNode;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [scrollResetKey]);
  const hasWindowControls = !!(onToggleFullscreen || fullscreenDisabled || onClose);
  // `@container` lets header actions (see AssistantPanel.tsx's
  // TrialPanelHeaderIcons) show text labels only when the panel is wide enough.
  return <section aria-label={ariaLabel ?? title} className="@container w-full h-full flex flex-col pt-6 pb-6 min-w-0">
    <div className={`flex items-center justify-between gap-3 mb-3 shrink-0 ${PANEL_PADDING_X}`}>
      <div className="flex items-center gap-2 min-w-0">
        <h2 className="text-lg leading-7 font-semibold text-slate-900 dark:text-white shrink-0">{title}
          {count > 0 && <span className="ml-2 inline-flex items-center justify-center min-w-5 h-5 px-1.5 rounded-full bg-blue-100 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400 text-xs font-bold">{count}</span>}
        </h2>
        {statusBadge}
      </div>
      <div className="flex items-center gap-1 shrink-0">
        {headerActions}
        {headerActions && hasWindowControls && <span aria-hidden className="mx-1 h-4 w-px bg-slate-200 dark:bg-slate-700" />}
        {(onToggleFullscreen || fullscreenDisabled) && (
          <Tooltip label={fullscreenDisabled ? "Fullscreen unavailable for bookmarked trials" : isFullscreen ? "Exit fullscreen" : "Fullscreen"}>
            <button
              onClick={fullscreenDisabled ? undefined : onToggleFullscreen}
              disabled={fullscreenDisabled}
              aria-label={isFullscreen ? "Exit fullscreen" : "Fullscreen"}
              className={`p-1.5 rounded-lg ${fullscreenDisabled ? "text-slate-300 dark:text-slate-600 cursor-not-allowed" : "text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"}`}
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" strokeWidth={2} /> : <Maximize2 className="w-4 h-4" strokeWidth={2} />}
            </button>
          </Tooltip>
        )}
        {onClose && (
          <Tooltip label="Collapse trial panel">
            <button onClick={onClose} aria-label="Collapse trial panel" className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"><PanelRightClose className="w-4 h-4" strokeWidth={2} /></button>
          </Tooltip>
        )}
      </div>
    </div>
    {description && <div className={`shrink-0 pb-3 ${PANEL_PADDING_X}`}>{description}</div>}
    {selfScrollingBody ? (
      // Child owns its own scroll region + fade — just give it the
      // available box and the shared horizontal padding, nothing else
      // (no second scroll container, no second fade overlay stacked on
      // top of the child's own).
      <div className={`relative flex-1 min-h-0 ${PANEL_PADDING_X}`}>{children}</div>
    ) : (
      // The hairline separates the header zone (title + criteria) from the
      // scrolling list. No top padding/fade here: list rows bring their own
      // vertical padding and run edge to edge up to the line.
      <div className="relative flex-1 min-h-0 border-t border-slate-200/70 dark:border-slate-700/60">
        <div ref={scrollRef} className={`absolute inset-0 overflow-y-auto bar-scroll ${PANEL_PADDING_X} pb-2`}>
          {children}
        </div>
        <BarScrollIndicator target={scrollRef} className="z-10" />
        {/* Simple gradient-overlay fade instead of a `mask-image` on the
         * scroll container itself — a thin pointer-events-none div
         * layered on top of the scroll area's bottom edge, fading from the
         * panel's own background color to transparent. Matches the panel
         * chrome's bg (see AssistantPanel.tsx's `bg-white dark:bg-[#181D26]`
         * on the outer rounded-[32px] wrapper) so the fade reads as part of
         * the panel rather than a visible seam. */}
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-4 bg-gradient-to-t from-white dark:from-[#181D26] to-transparent" />
      </div>
    )}
  </section>;
}
