"use client";
import { useEffect, useRef, type ReactNode, type Ref } from "react";
import { BarScrollIndicator } from "@/components/ui/BarScrollIndicator";
import { ArrowLeft, PanelRightClose } from "lucide-react";
import { Tooltip } from "@/components/ui/Tooltip";
import { ToastScope, ToastSlot } from "@/components/ui/Toast";
import { TrialsAskDock, useMobileDock, type DockDetail } from "@/components/MobileDock";
import { GlassDock } from "@/components/assistant-ui/AskInput";
import { useScrolledPast } from "@/hooks/useScrolledPast";
import { CompactAppMenu } from "@/components/AppMenu";

// 24px, 32px from xl up (≥1280px, where both panels have room for it).
export const PANEL_PADDING_X = "px-6 xl:px-8";
/** Cancels PANEL_PADDING_X so a child (e.g. a result row) can span the panel edge to edge. */
export const PANEL_BLEED_X = "-mx-6 xl:-mx-8";
/** Same, for absolutely positioned overlays (hairlines, docks). */
export const PANEL_BLEED_INSET_X = "-inset-x-6 xl:-inset-x-8";
/**
 * The panels' top-edge hairline: only drawn once content is scrolled under
 * the header (bottom edges use the frosted GlassDock instead).
 */
export const scrollEdgeBorder = (scrolledUnder: boolean) =>
  `transition-colors duration-150 ${scrolledUnder ? "border-slate-200/70 dark:border-slate-700/60" : "border-transparent"}`;

/**
 * Trial Panel title bars (list views and the details sheet share these, so
 * switching views never shifts the bar): a 40px row with the same top
 * offset, laid out as
 *   [Back or app menu] [Title] ··· [view actions] | [panel-wide actions]
 * Panel-wide actions (New search / History) only appear on top-level views.
 */
export const PANEL_HEADER_PT = "pt-2.5 lg:pt-[18px]";
export const PANEL_HEADER_ROW = "flex h-10 items-center gap-3";
/** Every title-bar button: ghost, 32px, rounded-lg; its label shows once the bar has room (`PANEL_HEADER_LABEL`). */
export const panelHeaderBtn = (tone: "default" | "active" | "saved" = "default") =>
  `inline-flex h-8 min-w-8 shrink-0 items-center justify-center gap-1.5 rounded-lg px-1.5 text-[0.8125rem] font-semibold transition-colors disabled:opacity-30 disabled:hover:bg-transparent disabled:cursor-not-allowed ${
    tone === "active"
      ? "bg-blue-50 dark:bg-blue-500/15 text-blue-600 dark:text-blue-400"
      : tone === "saved"
      ? "text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-500/10"
      : "text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white"
  }`;
/** Extra side padding for a title-bar button while its label is showing. */
export const PANEL_HEADER_BTN_LABELLED = "@xl:pl-2 @xl:pr-2.5";
export const PANEL_HEADER_LABEL = "hidden @xl:inline";

/** Back from a sub-view (Edit filters, trial details): the one back control, in the leading slot. */
export function PanelBackButton({ label = "Back to results", onClick, buttonRef }: {
  label?: string;
  onClick: () => void;
  buttonRef?: Ref<HTMLButtonElement>;
}) {
  // "Back to results" → "Results" while the bar is narrow.
  const short = label.replace(/^back to\s+/i, "").replace(/^./, (c) => c.toUpperCase());
  return (
    <button ref={buttonRef} type="button" onClick={onClick} aria-label={label} className={`${panelHeaderBtn()} -ml-1.5 pr-2.5`}>
      <ArrowLeft className="h-4 w-4" strokeWidth={2} />
      <span className="@xl:hidden">{short}</span>
      <span className={PANEL_HEADER_LABEL}>{label}</span>
    </button>
  );
}

/**
 * Bottom ask bar spacing. Phones keep it tight — 12px around the 56px box,
 * plus the home-indicator inset — so the list and details keep their room.
 */
export const DOCK_PADDING_Y = "pt-5 pb-6 chat-compact:pt-3 chat-compact:pb-[max(0.75rem,env(safe-area-inset-bottom))]";

/**
 * The Trials ask bar (mobile, desktop with Chat minimized), rendered once
 * over both the list and the details sheet — render it last inside their
 * shared `data-dock-host` wrapper. The sheet slides beneath it, so the box
 * never moves; with details open its questions are about that trial (see TrialsAskDock).
 */
export function TrialsDock({ placeholder = "Ask TrialChat…", detail, hidden }: { placeholder?: string; detail?: DockDetail; hidden?: boolean }) {
  if (!useMobileDock() || hidden) return null;
  return (
    <GlassDock>
      <div className={`${PANEL_PADDING_X} ${DOCK_PADDING_Y}`}>
        <TrialsAskDock placeholder={placeholder} detail={detail} />
      </div>
    </GlassDock>
  );
}

/** Shared visual structure; callers own search vs. snapshot behavior. */
export function TrialPanelShell({ title, ariaLabel, onClose, onBack, headerActions, description, selfScrollingBody, scrollResetKey, appMenu = true, children }: {
  title: string;
  /** Stable landmark name for assistive tech when `title` is dynamic (e.g. "9 matching trials"). Defaults to `title`. */
  ariaLabel?: string;
  onClose?: () => void;
  /** Extra controls rendered to the right of the title (e.g. the Trial
   * Panel's New Search / Search History icon row — top-level views only,
   * so leave it out on sub-views like Edit filters). Rendered alongside
   * `onClose` if supplied. Window controls (expand / hide) live on the
   * Chat card only — see AssistantPanel.tsx. */
  headerActions?: ReactNode;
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
  /** A sub-view (e.g. Edit filters): a back arrow before the title, in place of the logo menu. */
  onBack?: () => void;
  /** Logo menu before the title in the compact Chat header (see AppMenu.tsx). Off for sub-views like Edit filters. */
  appMenu?: boolean;
  children: ReactNode;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [scrollResetKey]);
  // Mobile / Chat minimized: the list scrolls under the frosted ask bar (TrialsDock, rendered by the caller over list and details), which runs to the pane's bottom edge.
  const dock = !!useMobileDock() && !selfScrollingBody;
  const listScrolled = useScrolledPast(scrollRef, 2, selfScrollingBody);
  // `@container` lets header actions (see AssistantPanel.tsx's
  // TrialPanelHeaderIcons) show text labels only when the panel is wide enough.
  // This panel's toasts float centered over the bottom of its body (see components/ui/Toast.tsx).
  const toastStack = (
    <div className="pointer-events-none absolute inset-x-0 bottom-3 z-20 flex justify-center px-4">
      <ToastSlot />
    </div>
  );
  return <ToastScope name="panel"><section aria-label={ariaLabel ?? title} className={`@container w-full h-full flex flex-col ${PANEL_HEADER_PT} ${dock || selfScrollingBody ? "" : "pb-6 typing:pb-3"} typing:pt-3 min-w-0`}>
    <div className={`typing:hidden ${PANEL_HEADER_ROW} justify-between mb-2 shrink-0 ${PANEL_PADDING_X}`}>
      <div className="flex items-center gap-2.5 min-w-0">
        {onBack ? <PanelBackButton onClick={onBack} /> : appMenu && <CompactAppMenu />}
        <h2 className="text-lg leading-7 font-semibold text-slate-900 dark:text-white shrink-0">{title}</h2>
      </div>
      <div className="flex items-center gap-1 shrink-0">
        {headerActions}
        {headerActions && onClose && <span aria-hidden className="mx-1 h-4 w-px bg-slate-200 dark:bg-slate-700" />}
        {onClose && (
          <Tooltip label="Collapse trial panel">
            <button onClick={onClose} aria-label="Collapse trial panel" className={panelHeaderBtn()}><PanelRightClose className="w-4 h-4" strokeWidth={2} /></button>
          </Tooltip>
        )}
      </div>
    </div>
    {description && <div className={`typing:hidden shrink-0 pb-1 ${PANEL_PADDING_X}`}>{description}</div>}
    {selfScrollingBody ? (
      // Child owns its own scroll region + fade — just give it the
      // available box and the shared horizontal padding, nothing else
      // (no second scroll container, no second fade overlay stacked on
      // top of the child's own).
      <div data-dock-host className={`relative flex-1 min-h-0 ${PANEL_PADDING_X}`}>
        {children}
        {/* Above the child's own GlassDock (TrialSearchStartForm's CTA bar). */}
        <div className="pointer-events-none absolute inset-x-0 z-30 flex justify-center px-4" style={{ bottom: "calc(var(--dock-h, 0px) + 0.75rem)" }}>
          <ToastSlot />
        </div>
      </div>
    ) : (
      // The hairline separates the header zone (title + criteria) from the
      // list once rows scroll under it. No top padding/fade here: list rows
      // bring their own vertical padding and run edge to edge up to the line.
      <div className={`relative flex-1 min-h-0 border-t ${scrollEdgeBorder(listScrolled)}`}>
        <div ref={scrollRef} className={`absolute inset-0 overflow-y-auto bar-scroll ${PANEL_PADDING_X}`} style={{ paddingBottom: "calc(var(--dock-h, 0px) + 0.5rem)" }}>
          {children}
        </div>
        <BarScrollIndicator target={scrollRef} className="z-10" />
        {/* Mobile: the frosted ask bar is the bottom edge. Otherwise a
         * simple gradient-overlay fade instead of a `mask-image` on the
         * scroll container itself — a thin pointer-events-none div
         * layered on top of the scroll area's bottom edge, fading from the
         * panel's own background color to transparent. Matches the panel
         * chrome's bg (see AssistantPanel.tsx's `bg-white dark:bg-[#181D26]`
         * on the outer rounded-[32px] wrapper) so the fade reads as part of
         * the panel rather than a visible seam. */}
        {dock ? (
          // Toasts float just above the ask bar.
          <div className="pointer-events-none absolute inset-x-0 z-20 flex justify-center px-4" style={{ bottom: "calc(var(--dock-h, 0px) + 0.75rem)" }}>
            <ToastSlot />
          </div>
        ) : (
          <>
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-4 bg-gradient-to-t from-white dark:from-[#181D26] to-transparent" />
            {toastStack}
          </>
        )}
      </div>
    )}
  </section></ToastScope>;
}
