"use client";

import { useRef, type KeyboardEvent, type PointerEvent, type RefObject } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { HANDLE_ACTIVE_CLS, HANDLE_IDLE_CLS } from "@/components/ui/handleStyles";

/**
 * Desktop "dual" layout splitter (Trial Panel | Chat), modeled on iPadOS
 * Split View / VS Code sashes:
 * - drag tracks 1:1 between the min/max widths, then rubber-bands;
 * - pulling (or flicking) past the edge by COLLAPSE_OVERSHOOT_PX collapses
 *   the shrinking card into the other card's fullscreen mode — the card that
 *   will go dims while armed so release is predictable;
 * - double-click / Enter resets, arrow keys nudge.
 *
 * The live width is written straight to `--chat-pct` on the stage (both
 * cards' widths are `calc()`s of it) and transitions are suspended via
 * `data-resizing`, so dragging never re-renders the React tree. The
 * committed value is reported through `onCommit` (persisted by the parent),
 * and `data-settling` gives the release a short, delay-free transition.
 */

export const CHAT_DEFAULT_PERCENT = 36;
export const CHAT_PERCENT_STORAGE_KEY = "chatPanelPercent";
const CHAT_MIN_PERCENT = 28;
const CHAT_MAX_PERCENT = 72;
const CHAT_MIN_PX = 340;
const TRIAL_MIN_PX = 400;
const COLLAPSE_OVERSHOOT_PX = 80;
const SNAP_POINTS = [CHAT_DEFAULT_PERCENT, 50];
const SNAP_WITHIN_PERCENT = 1.5;
const KEY_STEP_PERCENT = 2;
export const SETTLE_MS = 280;

const rubberband = (overshoot: number, dimension: number, c = 0.55) =>
  (overshoot * dimension * c) / (dimension + c * Math.abs(overshoot));
/** Apple's momentum projection; 0.99 = snappy deceleration. */
const project = (velocity: number, d = 0.99) => ((velocity / 1000) * d) / (1 - d);

function bounds(width: number) {
  const min = Math.max(CHAT_MIN_PERCENT, (CHAT_MIN_PX / width) * 100);
  const max = Math.min(CHAT_MAX_PERCENT, 100 - (TRIAL_MIN_PX / width) * 100);
  return { min: Math.min(min, max), max };
}

/** Animates the dual ratio to `desired` (clamped to the stage's bounds) and returns the applied value. */
export function setChatPercentAnimated(stage: HTMLElement, desired: number) {
  const { min, max } = bounds(stage.getBoundingClientRect().width);
  const value = Math.round(Math.min(max, Math.max(min, desired)) * 10) / 10;
  settle(stage, value);
  return value;
}

export function clampChatPercent(value: number) {
  return Math.min(CHAT_MAX_PERCENT, Math.max(CHAT_MIN_PERCENT, value));
}

function settle(stage: HTMLElement, percent: number) {
  delete stage.dataset.resizing;
  delete stage.dataset.collapse;
  stage.dataset.settling = "";
  stage.style.setProperty("--chat-pct", String(percent));
  window.setTimeout(() => delete stage.dataset.settling, SETTLE_MS);
}

type Collapse = "chat" | "trial";

export function PanelSplitter({
  stageRef,
  percent,
  visible,
  onCommit,
  onCollapse,
}: {
  stageRef: RefObject<HTMLDivElement | null>;
  percent: number;
  visible: boolean;
  onCommit: (percent: number) => void;
  /** "chat" = Chat collapsed (→ trial-full); "trial" = Trial collapsed (→ chat-full). */
  onCollapse: (which: Collapse) => void;
}) {
  const drag = useRef<{
    startX: number;
    startPercent: number;
    width: number;
    raw: number;
    samples: { x: number; t: number }[];
  } | null>(null);

  const commit = (value: number) => {
    const stage = stageRef.current;
    if (!stage) return;
    settle(stage, value);
    onCommit(value);
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    const stage = stageRef.current;
    if (e.button !== 0 || !stage) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = {
      startX: e.clientX,
      startPercent: percent,
      width: stage.getBoundingClientRect().width,
      raw: percent,
      samples: [{ x: e.clientX, t: e.timeStamp }],
    };
    stage.dataset.resizing = "";
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
  };

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    const stage = stageRef.current;
    if (!d || !stage) return;
    d.samples.push({ x: e.clientX, t: e.timeStamp });
    while (d.samples.length > 2 && e.timeStamp - d.samples[0].t > 100) d.samples.shift();
    // Divider moving left = Chat (right card) grows.
    const rawPx = (d.startPercent / 100) * d.width + (d.startX - e.clientX);
    d.raw = (rawPx / d.width) * 100;
    const { min, max } = bounds(d.width);
    const minPx = (min / 100) * d.width;
    const maxPx = (max / 100) * d.width;
    const dim = d.width * 0.3;
    const visualPx =
      rawPx < minPx ? minPx - rubberband(minPx - rawPx, dim) : rawPx > maxPx ? maxPx + rubberband(rawPx - maxPx, dim) : rawPx;
    stage.style.setProperty("--chat-pct", String((visualPx / d.width) * 100));
    const armed: Collapse | null =
      rawPx < minPx - COLLAPSE_OVERSHOOT_PX ? "chat" : rawPx > maxPx + COLLAPSE_OVERSHOOT_PX ? "trial" : null;
    if (armed) stage.dataset.collapse = armed;
    else delete stage.dataset.collapse;
  };

  const endDrag = (e: PointerEvent<HTMLDivElement>, cancelled = false) => {
    const d = drag.current;
    const stage = stageRef.current;
    drag.current = null;
    document.body.style.cursor = "";
    document.body.style.userSelect = "";
    if (!d || !stage) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    if (cancelled) return commit(d.startPercent);

    const first = d.samples[0];
    const last = d.samples[d.samples.length - 1];
    const dt = last.t - first.t;
    // px/s in the "Chat grows" direction.
    const velocity = dt > 0 && e.timeStamp - last.t < 80 ? (-(last.x - first.x) / dt) * 1000 : 0;
    const projectedPx = (d.raw / 100) * d.width + project(velocity);
    const { min, max } = bounds(d.width);
    const collapse: Collapse | null =
      projectedPx < (min / 100) * d.width - COLLAPSE_OVERSHOOT_PX
        ? "chat"
        : projectedPx > (max / 100) * d.width + COLLAPSE_OVERSHOOT_PX
        ? "trial"
        : null;
    if (collapse) {
      // Let the regular dual→fullscreen choreography take over; the dual
      // ratio stays what it was before the drag for when it's restored.
      delete stage.dataset.resizing;
      delete stage.dataset.collapse;
      stage.style.setProperty("--chat-pct", String(d.startPercent));
      return onCollapse(collapse);
    }
    let target = Math.min(max, Math.max(min, d.raw));
    const snap = SNAP_POINTS.find((p) => Math.abs(p - target) <= SNAP_WITHIN_PERCENT && p >= min && p <= max);
    if (snap !== undefined) target = snap;
    commit(Math.round(target * 10) / 10);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const width = stageRef.current?.getBoundingClientRect().width;
    if (!width) return;
    const { min, max } = bounds(width);
    const next =
      e.key === "ArrowLeft"
        ? percent + KEY_STEP_PERCENT
        : e.key === "ArrowRight"
        ? percent - KEY_STEP_PERCENT
        : e.key === "Home"
        ? min
        : e.key === "End"
        ? max
        : e.key === "Enter"
        ? CHAT_DEFAULT_PERCENT
        : null;
    if (next === null) return;
    e.preventDefault();
    commit(Math.min(max, Math.max(min, next)));
  };

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize chat panel"
      aria-valuenow={Math.round(percent)}
      aria-valuemin={CHAT_MIN_PERCENT}
      aria-valuemax={CHAT_MAX_PERCENT}
      aria-hidden={!visible}
      tabIndex={visible ? 0 : -1}
      title="Drag to resize · drag to the edge to go fullscreen · double-click to reset"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(e) => endDrag(e)}
      onPointerCancel={(e) => endDrag(e, true)}
      onLostPointerCapture={(e) => drag.current && endDrag(e)}
      onDoubleClick={() => commit(CHAT_DEFAULT_PERCENT)}
      onKeyDown={onKeyDown}
      // 16px hit area centered in the 12px gap between the cards.
      className={`group/splitter absolute inset-y-0 z-20 hidden lg:flex w-4 translate-x-1/2 cursor-col-resize touch-none items-center justify-center outline-none transition-[right,opacity] duration-[280ms] ease-[cubic-bezier(0.32,0.72,0,1)] group-data-[resizing]/stage:transition-none ${
        visible ? "opacity-100" : "opacity-0 pointer-events-none"
      }`}
      style={{ right: "calc(var(--chat-pct, 36) * 1%)" }}
    >
      <span
        aria-hidden
        className="h-10 w-1 rounded-full bg-slate-300/70 dark:bg-slate-600/70 transition-[height,background-color] duration-150 group-hover/splitter:h-14 group-hover/splitter:bg-slate-400 group-focus-visible/splitter:h-14 group-focus-visible/splitter:bg-blue-500 group-active/splitter:h-14 group-active/splitter:bg-blue-500 dark:group-hover/splitter:bg-slate-400 group-data-[collapse]/stage:bg-blue-500"
      />
    </div>
  );
}

const PULL_COMMIT_PX = 56;

/**
 * Fullscreen counterpart of the splitter: a tab on the edge where the hidden
 * card lives. Click it, or pull it inward (past PULL_COMMIT_PX or with a
 * flick), to bring the dual layout back.
 */
export function PanelEdgeTab({
  side,
  label,
  activity = null,
  onRestore,
}: {
  side: "left" | "right";
  label: string;
  /** Same cue as the mobile Chat edge handle: blue while replying (pulsing) or unread. */
  activity?: "running" | "unread" | null;
  onRestore: () => void;
}) {
  const tabRef = useRef<HTMLButtonElement>(null);
  const drag = useRef<{ startX: number; moved: boolean; samples: { x: number; t: number }[] } | null>(null);
  const inward = side === "right" ? -1 : 1;

  const setOffset = (px: number, animate: boolean) => {
    const el = tabRef.current;
    if (!el) return;
    el.style.transition = animate ? "transform 280ms cubic-bezier(0.32,0.72,0,1)" : "none";
    el.style.transform = `translate(${px}px, -50%)`;
  };

  return (
    <button
      ref={tabRef}
      type="button"
      aria-label={label}
      title={label}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { startX: e.clientX, moved: false, samples: [{ x: e.clientX, t: e.timeStamp }] };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d) return;
        d.samples.push({ x: e.clientX, t: e.timeStamp });
        while (d.samples.length > 2 && e.timeStamp - d.samples[0].t > 100) d.samples.shift();
        const pull = (e.clientX - d.startX) * inward;
        if (Math.abs(pull) > 4) d.moved = true;
        setOffset(inward * (pull > 0 ? rubberband(pull, 120) : -rubberband(-pull, 24)), false);
      }}
      onPointerUp={(e) => {
        const d = drag.current;
        drag.current = null;
        if (!d) return;
        setOffset(0, true);
        if (!d.moved) return onRestore();
        const first = d.samples[0];
        const last = d.samples[d.samples.length - 1];
        const dt = last.t - first.t;
        const velocity = dt > 0 ? (((last.x - first.x) * inward) / dt) * 1000 : 0;
        if ((e.clientX - d.startX) * inward + project(velocity) > PULL_COMMIT_PX) onRestore();
      }}
      onPointerCancel={() => {
        drag.current = null;
        setOffset(0, true);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onRestore();
        }
      }}
      // Same geometry as the mobile EdgeHandle: a 44px hit area whose 16px
      // pill straddles the card edge (centered on it).
      className={`absolute top-1/2 z-20 hidden lg:flex h-16 w-11 touch-none cursor-grab active:cursor-grabbing items-center ${
        side === "right" ? "-right-4 justify-end pr-2" : "-left-4 justify-start pl-2"
      } group/tab outline-none`}
      style={{ transform: "translate(0px, -50%)" }}
    >
      <span
        aria-hidden
        className={`flex h-10 w-4 items-center justify-center rounded-full shadow-sm shadow-slate-900/15 transition-[opacity,background-color,color] duration-300 group-hover/tab:opacity-100 group-focus-visible/tab:opacity-100 group-focus-visible/tab:ring-2 group-focus-visible/tab:ring-blue-500 ${
          activity ? `${HANDLE_ACTIVE_CLS} opacity-100` : `${HANDLE_IDLE_CLS} opacity-60`
        } ${activity === "running" ? "motion-safe:animate-pulse" : ""}`}
      >
        {side === "right" ? <ChevronLeft className="h-3.5 w-3.5" strokeWidth={3} /> : <ChevronRight className="h-3.5 w-3.5" strokeWidth={3} />}
      </span>
    </button>
  );
}
