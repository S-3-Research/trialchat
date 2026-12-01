"use client";

import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  type MouseEvent as ReactMouseEvent,
  type MutableRefObject,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { LayoutList, MessageSquareText } from "lucide-react";
import { useAui, useAuiState } from "@assistant-ui/react";
import { useTrialSearch } from "@/contexts/TrialSearchContext";
import type { Trial } from "@/lib/types/trialSearch";
import { ASK_RAISED_SHADOW, ASK_ROW_CLASS, StandaloneAskInput } from "@/components/assistant-ui/AskInput";
import { ThinkingRing } from "@/components/ui/ThinkingRing";

export type MobileTab = "trials" | "chat";
export type TabActivity = "running" | "unread" | null;

/**
 * Mobile Trials ⇄ Chat switch, choreographed as one progress value
 * p ∈ [0, 1] (0 = Trials full screen, 1 = Chat full screen): the current
 * pane insets into a card, the two cards slide like a carousel, and the
 * new one expands back to full screen. Taps play p over time; a horizontal
 * drag on any dock control scrubs p, so both paths share the same frames.
 */
const DURATION_MS = 480;
const SAMPLES = 24;
const CARD_SCALE = 0.92;
const CARD_RADIUS_PX = 28;
const DRAG_SLOP_PX = 8;
/** Release faster than this (progress per ms, ≈0.5px/ms on a phone) commits in the flick direction. */
const FLICK_P_PER_MS = 0.0025;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;
const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
/** Inset quickly at the start, expand back at the end. */
const cardness = (p: number) => easeOutCubic(clamp01(Math.min(p, 1 - p) / 0.28));
/** Horizontal travel; overlaps the inset/expand phases so the motion never stalls between them. */
const travel = (p: number) => easeInOutCubic(clamp01((p - 0.12) / 0.76));

/** Extra room past the page gutter for a card pane's soft shadow (PANEL_CARD_CLASS in AssistantPanel.tsx). */
const CARD_SHADOW_PX = 64;

/**
 * `overshootPx`: how far past its own width a pane travels to be fully off
 * screen. 0 for edge-to-edge panes; card panes (tablets) sit inside page
 * gutters, so one width alone leaves the gutter-wide edge of the parked
 * card (and its shadow) in view — which then blinked out when it was hidden
 * at rest.
 */
function frame(p: number, cardAtRest = false, overshootPx = 0) {
  const c = cardness(p);
  const s = travel(p);
  const scale = 1 - (1 - CARD_SCALE) * c;
  // Divided by scale so the visible radius is CARD_RADIUS_PX at full inset.
  // Panes that are already cards at rest keep their own CSS radius.
  const borderRadius = cardAtRest ? "" : `${(CARD_RADIUS_PX * c) / scale}px`;
  const shift = (fraction: number) => `translateX(calc(${fraction * 100}% + ${fraction * overshootPx}px))`;
  return {
    trials: { transform: `${shift(-s)} scale(${scale})`, borderRadius },
    chat: { transform: `${shift(1 - s)} scale(${scale})`, borderRadius },
  };
}

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;


function clearPane(el: HTMLElement | null) {
  if (!el) return;
  el.style.transform = "";
  el.style.borderRadius = "";
  el.style.visibility = "";
}

type DragHandlers = {
  onPointerDown: (e: ReactPointerEvent<HTMLElement>) => void;
  onPointerMove: (e: ReactPointerEvent<HTMLElement>) => void;
  onPointerUp: (e: ReactPointerEvent<HTMLElement>) => void;
  onPointerCancel: (e: ReactPointerEvent<HTMLElement>) => void;
  onClickCapture: (e: ReactMouseEvent) => void;
};

/**
 * `cardAtRest`: tablets, where panes are cards under the full header — the
 * switch then only dips, slides and settles back (no radius change), and
 * cards may slide out through the page gutters.
 */
export function useTabCarousel(enabled: boolean, tab: MobileTab, setTab: (tab: MobileTab) => void, { cardAtRest = false } = {}) {
  const trialsRef = useRef<HTMLDivElement>(null);
  const chatRef = useRef<HTMLDivElement>(null);
  const pRef = useRef(tab === "chat" ? 1 : 0);
  const running = useRef<{ list: Animation[]; from: number; to: number } | null>(null);
  const tabRef = useRef(tab);
  tabRef.current = tab;
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;
  const setTabRef = useRef(setTab);
  setTabRef.current = setTab;
  const cardAtRestRef = useRef(cardAtRest);
  cardAtRestRef.current = cardAtRest;
  // Measured from the panes' untransformed row (each card's parent spans it).
  const overshoot = useCallback(() => {
    const row = trialsRef.current?.parentElement;
    if (!cardAtRestRef.current || !row) return 0;
    const r = row.getBoundingClientRect();
    return Math.max(r.left, window.innerWidth - r.right) + CARD_SHADOW_PX;
  }, []);

  const apply = useCallback((p: number) => {
    pRef.current = p;
    const trials = trialsRef.current;
    const chat = chatRef.current;
    const f = frame(p, cardAtRestRef.current, overshoot());
    if (p === 0 || p === 1) {
      // At rest the active pane has no transform (it would make the pane a
      // containing block for fixed-position descendants); the other one
      // stays parked off-screen and hidden (out of tab order), so revealing
      // it to focus the composer can't flash it over the active pane.
      const [active, parked, parkedFrame] = p === 0 ? [trials, chat, f.chat] : [chat, trials, f.trials];
      clearPane(active);
      if (parked) {
        parked.style.transform = parkedFrame.transform;
        parked.style.borderRadius = "";
        parked.style.visibility = "hidden";
      }
      return;
    }
    for (const [el, style] of [[trials, f.trials], [chat, f.chat]] as const) {
      if (!el) continue;
      el.style.visibility = "";
      el.style.transform = style.transform;
      el.style.borderRadius = style.borderRadius;
    }
  }, [overshoot]);

  /** Freezes an in-flight animation at its current progress. */
  const stop = useCallback(() => {
    const r = running.current;
    if (!r) return;
    const progress = r.list[0]?.effect?.getComputedTiming().progress;
    running.current = null;
    apply(progress == null ? r.to : r.from + (r.to - r.from) * progress);
    r.list.forEach((a) => a.cancel());
  }, [apply]);

  const animateTo = useCallback((to: number) => {
    stop();
    const from = pRef.current;
    const trials = trialsRef.current;
    const chat = chatRef.current;
    if (from === to || !trials || !chat) return apply(to);
    if (reducedMotion()) {
      apply(to);
      (to === 1 ? chat : trials).animate({ opacity: [0, 1] }, { duration: 150, easing: "ease-out" });
      return;
    }
    const card = cardAtRestRef.current;
    const extra = overshoot();
    const frames = Array.from({ length: SAMPLES + 1 }, (_, k) => frame(from + ((to - from) * k) / SAMPLES, card, extra));
    const timing: KeyframeAnimationOptions = { duration: Math.max(200, DURATION_MS * Math.abs(to - from)), easing: "linear", fill: "forwards" };
    trials.style.visibility = "";
    chat.style.visibility = "";
    // Transform and radius as separate effects so the transform one stays on the compositor.
    const list = [
      trials.animate(frames.map((f) => ({ transform: f.trials.transform })), timing),
      chat.animate(frames.map((f) => ({ transform: f.chat.transform })), timing),
      ...(card
        ? []
        : [
            trials.animate(frames.map((f) => ({ borderRadius: f.trials.borderRadius })), timing),
            chat.animate(frames.map((f) => ({ borderRadius: f.chat.borderRadius })), timing),
          ]),
    ];
    const r = { list, from, to };
    running.current = r;
    list[0].finished.then(
      () => {
        if (running.current !== r) return;
        running.current = null;
        apply(to);
        list.forEach((a) => a.cancel());
      },
      () => {}
    );
  }, [apply, stop, overshoot]);

  const mounted = useRef(false);
  useLayoutEffect(() => {
    const target = tab === "chat" ? 1 : 0;
    if (!enabled) {
      // Desktop reuses the same elements as its own cards.
      running.current?.list.forEach((a) => a.cancel());
      running.current = null;
      clearPane(trialsRef.current);
      clearPane(chatRef.current);
      mounted.current = false;
      pRef.current = target;
      return;
    }
    if (!mounted.current) {
      mounted.current = true;
      apply(target);
      return;
    }
    animateTo(target);
  }, [enabled, tab, apply, animateTo]);

  /**
   * Switches tabs. `focusComposer` focuses the chat input inside the same
   * user gesture — iOS only raises the keyboard for a synchronous focus().
   */
  const go = useCallback((next: MobileTab, focusComposer = false) => {
    const chat = chatRef.current;
    if (next === "chat" && focusComposer && chat) {
      chat.style.visibility = "";
      chat.querySelector<HTMLTextAreaElement>("textarea")?.focus({ preventScroll: true });
    }
    setTabRef.current(next);
  }, []);

  // Horizontal drag on a dock control scrubs the switch. The dock rides
  // with its pane, so the pane follows the finger: dragging left brings
  // Chat in, right brings Trials back. Half the screen = one full switch.
  const drag = useRef<{ id: number; x0: number; p0: number; span: number; active: boolean; lastX: number; lastT: number; v: number } | null>(null);
  const suppressClick = useRef(false);
  const dragHandlers = useMemo<DragHandlers>(() => {
    const release = (e: ReactPointerEvent<HTMLElement>, allowFlick: boolean) => {
      const d = drag.current;
      if (!d || e.pointerId !== d.id) return;
      drag.current = null;
      if (!d.active) return;
      suppressClick.current = true;
      // A stale velocity (finger held still before lifting) shouldn't count as a flick.
      const v = allowFlick && e.timeStamp - d.lastT < 100 ? d.v : 0;
      const target = Math.abs(v) > FLICK_P_PER_MS ? (v > 0 ? 1 : 0) : pRef.current >= 0.5 ? 1 : 0;
      const next: MobileTab = target === 1 ? "chat" : "trials";
      if (next !== tabRef.current) setTabRef.current(next);
      else animateTo(target);
    };
    return {
      onPointerDown: (e) => {
        if (!enabledRef.current || !e.isPrimary) return;
        suppressClick.current = false;
        drag.current = { id: e.pointerId, x0: e.clientX, p0: 0, span: window.innerWidth / 2, active: false, lastX: e.clientX, lastT: e.timeStamp, v: 0 };
      },
      onPointerMove: (e) => {
        const d = drag.current;
        if (!d || e.pointerId !== d.id) return;
        if (!d.active) {
          if (Math.abs(e.clientX - d.x0) < DRAG_SLOP_PX) return;
          d.active = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          stop();
          d.p0 = pRef.current;
          d.x0 = e.clientX;
        }
        const dt = e.timeStamp - d.lastT;
        if (dt > 0) d.v = -(e.clientX - d.lastX) / dt / d.span;
        d.lastX = e.clientX;
        d.lastT = e.timeStamp;
        const p = clamp01(d.p0 - (e.clientX - d.x0) / d.span);
        if (reducedMotion()) pRef.current = p;
        else apply(p);
      },
      onPointerUp: (e) => release(e, true),
      onPointerCancel: (e) => release(e, false),
      onClickCapture: (e) => {
        if (!suppressClick.current) return;
        suppressClick.current = false;
        e.preventDefault();
        e.stopPropagation();
      },
    };
  }, [apply, stop, animateTo]);

  return { trialsRef, chatRef, go, dragHandlers };
}

export type MobileDockValue = {
  go: (tab: MobileTab, focusComposer?: boolean) => void;
  /** Mobile only: horizontal drags on dock controls scrub the tab switch. */
  dragHandlers?: DragHandlers;
  chatActivity: TabActivity;
  trialsActivity: TabActivity;
  /** The Trials list ask box's unsent draft; handed to the Chat composer once Chat docks beside Trials. */
  draftRef: MutableRefObject<string>;
  /** A question was just sent from here: bring Chat forward once its answer starts. */
  revealForAnswer: () => void;
};

/**
 * Present whenever Trials and Chat aren't side by side — mobile, and the
 * desktop Trial fullscreen — so there's exactly one ask box on screen.
 * Surfaces that own a bottom edge read it to render their part of the dock:
 * the Trials list's and details' ask rows, the start form's Chat button,
 * and the composer's Trials button.
 */
export const MobileDockContext = createContext<MobileDockValue | null>(null);
export const useMobileDock = () => useContext(MobileDockContext);

// Dock controls take horizontal drags (scrub) but leave vertical ones to the
// page, and never select or show a callout on long-press.
const DOCK_CONTROL_CLASS = "touch-pan-y select-none [-webkit-touch-callout:none]";

const ActivityDot = ({ activity, className = "" }: { activity: TabActivity; className?: string }) =>
  activity ? (
    <span aria-hidden className={`absolute h-2.5 w-2.5 rounded-full bg-blue-500 ring-2 ring-white dark:ring-[#181D26] ${activity === "running" ? "motion-safe:animate-pulse" : ""} ${className}`} />
  ) : null;

/**
 * `data-ask-anchor` marks what Chat folds into when it's hidden on desktop
 * (the ask row, or this button alone on the start form — see LiquidBridge.tsx);
 * it stays out of sight until the droplet lands on it.
 */
export const ASK_ANCHOR_CLASS = "group-data-[liquid=collapse]/stage:opacity-0";

const roundDockButton = `${DOCK_CONTROL_CLASS} relative flex h-14 w-14 shrink-0 items-center justify-center rounded-full border border-slate-200/80 dark:border-slate-700/70 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 ${ASK_RAISED_SHADOW} transition-[transform,background-color] duration-100 ease-out active:scale-[0.95] pointer-fine:hover:bg-slate-50 dark:pointer-fine:hover:bg-slate-800`;

/**
 * Round Chat button: beside the start form's CTA, the Trials list's ask box
 * and the details ask box. Chat's state uses the app's shared signals rather
 * than anything resembling the logo's soft spark: the breathing outline
 * while a reply streams, a crisp notification badge once one is waiting.
 */
export function DockChatButton() {
  const dock = useMobileDock();
  if (!dock) return null;
  const a = dock.chatActivity;
  return (
    <button type="button" data-ask-anchor {...dock.dragHandlers} onClick={() => dock.go("chat")} aria-label={`Open chat${a === "running" ? " (replying)" : a === "unread" ? " (new reply)" : ""}`} className={`${roundDockButton} ${ASK_ANCHOR_CLASS}`}>
      <ThinkingRing active={a === "running"} />
      <MessageSquareText aria-hidden className="h-5 w-5" strokeWidth={2} />
      {a === "unread" && <span aria-hidden className="absolute right-2.5 top-2.5 h-2.5 w-2.5 rounded-full bg-blue-500 ring-2 ring-white dark:ring-slate-900" />}
    </button>
  );
}

/** Round Trials button to the left of the Chat composer. */
export function DockTrialsButton() {
  const dock = useMobileDock();
  if (!dock) return null;
  const a = dock.trialsActivity;
  return (
    <button type="button" {...dock.dragHandlers} onClick={() => dock.go("trials")} aria-label={`Back to trials${a === "running" ? " (updating)" : a === "unread" ? " (new results)" : ""}`} className={roundDockButton}>
      <LayoutList aria-hidden className="h-5 w-5" strokeWidth={2} />
      <ActivityDot activity={a} className="right-2.5 top-2.5" />
    </button>
  );
}

const SUGGESTION_SEPARATOR = "\u0001";

/**
 * The follow-ups attached to the latest reply (the `suggestions` UI message
 * Chat renders under it — see SuggestionsWidget in tool-ui.tsx); none while
 * a reply is streaming or once the user has sent something newer.
 */
function useLatestSuggestions(): string[] {
  // A string, so the selector's result is stable between renders.
  const joined = useAuiState((s) => {
    if (s.thread.isRunning) return "";
    const last = s.thread.messages[s.thread.messages.length - 1];
    if (last?.role !== "assistant") return "";
    for (let i = last.content.length - 1; i >= 0; i--) {
      const part = last.content[i];
      if (part.type !== "data" || part.name !== "suggestions") continue;
      const list = (part.data as { suggestions?: string[] } | undefined)?.suggestions;
      return list?.length ? list.join(SUGGESTION_SEPARATOR) : "";
    }
    return "";
  });
  return useMemo(() => (joined ? joined.split(SUGGESTION_SEPARATOR) : []), [joined]);
}

/**
 * Trials dock content (mobile, desktop Trial fullscreen): [Chat button]
 * [ask box] — one box shared by the list and the details sheet, so it stays
 * put (draft, replying state and all) as details open and close. Asking from here is scoped to the pinned trials,
 * exactly like the Chat composer, then brings Chat into view for the answer.
 * Chat's follow-up suggestions come along as bubbles off the ask box, since
 * the reply they'd sit under isn't on screen here; the box and the Chat
 * button also show Chat's state (replying / new reply).
 */
export type DockDetail = {
  trial: Trial;
  /** Sends a question that already names the trial (the details sheet's own ask path). */
  onAsk: (question: string) => void;
};

export function TrialsAskDock({ placeholder, detail }: {
  placeholder: string;
  /** Open trial details: questions are about that trial — named in the message when sent; the page itself shows which trial, so no chip. */
  detail?: DockDetail;
}) {
  const dock = useMobileDock();
  const aui = useAui();
  const { search, toggleTrialSelection, markTrialAsked } = useTrialSearch();
  const suggestions = useLatestSuggestions();
  if (!dock) return null;
  const detailTrial = detail?.trial;
  const detailScoped = !!detail;
  const scoped = (search.selectedTrialIds ?? [])
    .map((id) => search.results.find((t) => t.id === id))
    .filter((t): t is NonNullable<typeof t> => Boolean(t) && !(detailScoped && t?.id === detailTrial?.id));
  const detailName = detailTrial ? (detailTrial.title ?? detailTrial.id ?? "this trial") : "";
  return (
    <div className={`${ASK_ROW_CLASS} flex flex-col`}>
      <div data-ask-anchor className={`flex items-end gap-2 ${ASK_ANCHOR_CLASS}`}>
        <DockChatButton />
        <div className="flex-1 min-w-0">
          <StandaloneAskInput
            ariaLabel="Ask TrialChat"
            placeholder={detailScoped || scoped.length > 0 ? "Ask about this trial…" : placeholder}
            draftRef={dock.draftRef}
            // A details page's own follow-ups are its quick questions (in the sheet); the list's come from the last reply.
            suggestions={detailScoped ? [] : suggestions}
            unread={dock.chatActivity === "unread"}
            scope={scoped.map((t) => ({
              key: t.id ?? t.title ?? "",
              label: t.title ?? t.id ?? "",
              onRemove: () => t.id && toggleTrialSelection(t.id),
            }))}
            onSend={(question) => {
              scoped.forEach((t) => t.id && markTrialAsked(t.id));
              if (detail && detailScoped) {
                const id = detailTrial?.id && detailTrial.title ? ` (${detailTrial.id})` : "";
                return detail.onAsk(`About "${detailName}"${id}: ${question}`);
              }
              dock.revealForAnswer();
              aui.thread.append(question);
            }}
          />
        </div>
      </div>
    </div>
  );
}
