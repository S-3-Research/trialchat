"use client";

import { useEffect, type RefObject } from "react";

/** Touches starting this close to either screen edge are left to the browser/OS back gestures. */
const EDGE_PX = 24;
/** Movement before deciding whether a touch is a horizontal swipe. */
const SLOP_PX = 10;
/** Release past this fraction of the element's width, or flicked faster than FLICK_PX_PER_MS, dismisses. */
const DISMISS_FRACTION = 0.35;
const FLICK_PX_PER_MS = 0.5;
const SETTLE_MS = 200;
const SETTLE_EASING = "cubic-bezier(0.23, 1, 0.32, 1)";

function inHorizontalScroller(target: EventTarget | null, root: Element) {
  for (let el = target instanceof Element ? target : null; el && el !== root; el = el.parentElement) {
    const { overflowX } = getComputedStyle(el);
    if ((overflowX === "auto" || overflowX === "scroll") && el.scrollWidth > el.clientWidth) return true;
  }
  return false;
}

type Options = {
  /** Direction the element leaves in: "right" for a pushed page (details sheet), "left" for a left drawer. */
  direction: "left" | "right";
  /**
   * Call onDismiss only after the slide-out finishes — for conditionally
   * rendered surfaces with no exit transition of their own. Otherwise it's
   * called on release and the element's own CSS transition takes over.
   */
  waitForExit?: boolean;
  /** Faded out in step with the drag (e.g. a scrim). */
  fadeRef?: RefObject<HTMLElement | null>;
};

/**
 * Touch: drag an open surface toward its edge to dismiss it, iOS-style — it
 * follows the finger and on release either finishes leaving (far or fast
 * enough) or springs back. Ignores touches in inputs and horizontally
 * scrolling rows, and vertical-ish drags (normal scrolling). Mouse input is
 * unaffected.
 */
export function useSwipeToDismiss(
  ref: RefObject<HTMLElement | null>,
  active: boolean,
  onDismiss: () => void,
  { direction, waitForExit = false, fadeRef }: Options
) {
  useEffect(() => {
    const el = ref.current;
    if (!el || !active) return;
    const sign = direction === "right" ? 1 : -1;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let state: "idle" | "pending" | "drag" | "leaving" = "idle";
    let startX = 0;
    let startY = 0;
    let dx = 0;
    let lastX = 0;
    let lastT = 0;
    let velocity = 0;
    let exitTimer: ReturnType<typeof setTimeout> | undefined;

    const apply = (offset: number, animate: boolean) => {
      const transition = animate && !reduceMotion ? `translate ${SETTLE_MS}ms ${SETTLE_EASING}` : "none";
      el.style.transition = transition;
      el.style.translate = offset ? `${offset}px 0` : "";
      const fade = fadeRef?.current;
      if (fade) {
        fade.style.transition = animate && !reduceMotion ? `opacity ${SETTLE_MS}ms ${SETTLE_EASING}` : "none";
        fade.style.opacity = offset ? String(Math.max(0, 1 - Math.abs(offset) / el.clientWidth)) : "";
      }
    };
    const clear = () => {
      el.style.transition = "";
      el.style.translate = "";
      if (fadeRef?.current) {
        fadeRef.current.style.transition = "";
        fadeRef.current.style.opacity = "";
      }
    };

    const onStart = (e: TouchEvent) => {
      if (state === "leaving") return;
      state = "idle";
      const t = e.touches[0];
      if (e.touches.length !== 1 || !t || t.clientX < EDGE_PX || t.clientX > window.innerWidth - EDGE_PX) return;
      if (e.target instanceof Element && e.target.closest("input, textarea, select, [contenteditable='true']")) return;
      if (inHorizontalScroller(e.target, el)) return;
      state = "pending";
      startX = lastX = t.clientX;
      startY = t.clientY;
      lastT = e.timeStamp;
      dx = velocity = 0;
    };
    const onMove = (e: TouchEvent) => {
      if (state !== "pending" && state !== "drag") return;
      const t = e.touches[0];
      if (!t) return;
      const mx = (t.clientX - startX) * sign;
      const my = t.clientY - startY;
      if (state === "pending") {
        if (Math.hypot(mx, my) < SLOP_PX) return;
        if (mx <= 0 || Math.abs(mx) < Math.abs(my) * 1.2) {
          state = "idle";
          return;
        }
        state = "drag";
      }
      // Ours now: keep the content from scrolling vertically under the finger.
      e.preventDefault();
      dx = Math.max(0, mx);
      const dt = e.timeStamp - lastT;
      if (dt > 0) velocity = 0.8 * (((t.clientX - lastX) * sign) / dt) + 0.2 * velocity;
      lastX = t.clientX;
      lastT = e.timeStamp;
      apply(dx * sign, false);
    };
    const onEnd = () => {
      if (state !== "drag") {
        if (state !== "leaving") state = "idle";
        return;
      }
      if (dx > el.clientWidth * DISMISS_FRACTION || velocity > FLICK_PX_PER_MS) {
        state = "leaving";
        apply(el.clientWidth * sign, true);
        if (!waitForExit) return onDismiss();
        exitTimer = setTimeout(onDismiss, reduceMotion ? 0 : SETTLE_MS);
      } else {
        state = "idle";
        apply(0, true);
      }
    };

    el.addEventListener("touchstart", onStart, { passive: true });
    el.addEventListener("touchmove", onMove, { passive: false });
    el.addEventListener("touchend", onEnd);
    el.addEventListener("touchcancel", onEnd);
    return () => {
      clearTimeout(exitTimer);
      el.removeEventListener("touchstart", onStart);
      el.removeEventListener("touchmove", onMove);
      el.removeEventListener("touchend", onEnd);
      el.removeEventListener("touchcancel", onEnd);
      // Dismissed (or unmounting): the element's own closed state takes over from here.
      clear();
    };
  }, [ref, active, onDismiss, direction, waitForExit, fadeRef]);
}

export type SwipeReveal = {
  /** Mount/open the surface synchronously (wrap state updates in flushSync) so it can follow the finger. */
  open: () => void;
  /** Undo `open` when the drag is released short of the threshold. */
  cancel: () => void;
  target: RefObject<HTMLElement | null>;
  /** Faded in step with the drag (e.g. a scrim). */
  fadeRef?: RefObject<HTMLElement | null>;
};

/**
 * Touch: drag across a surface to pull an adjacent one in — `fromLeft` is
 * revealed by a rightward drag (e.g. a left drawer), `fromRight` by a
 * leftward one. The revealed surface tracks the finger from fully off-screen
 * and on release either settles open or slides back and is cancelled. Same
 * exclusions as useSwipeToDismiss, plus anything inside `[data-swipe-ignore]`
 * (e.g. an open details sheet, which owns its own horizontal swipe).
 *
 * `config` must be referentially stable (useMemo) and `active` must not
 * flip as a result of `open()` — either would tear the listeners down
 * mid-drag; gate per-gesture with `canStart` instead.
 */
export function useSwipeToReveal(
  ref: RefObject<HTMLElement | null>,
  active: boolean,
  config: { fromLeft?: SwipeReveal; fromRight?: SwipeReveal; canStart?: () => boolean }
) {
  useEffect(() => {
    const root = ref.current;
    if (!root || !active) return;
    const { fromLeft, fromRight, canStart } = config;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let state: "idle" | "pending" | "drag" | "settling" = "idle";
    let reveal: SwipeReveal | undefined;
    let el: HTMLElement | null = null;
    let sign = 1;
    let width = 1;
    let progress = 0;
    let startX = 0;
    let startY = 0;
    let lastX = 0;
    let lastT = 0;
    let velocity = 0;
    let settleTimer: ReturnType<typeof setTimeout> | undefined;

    const apply = (p: number, animate: boolean) => {
      if (!el) return;
      const timing = animate && !reduceMotion ? `${SETTLE_MS}ms ${SETTLE_EASING}` : "";
      el.style.transition = timing ? `translate ${timing}` : "none";
      // fromLeft sits at -width when closed, fromRight at +width.
      el.style.translate = `${-sign * (1 - p) * width}px 0`;
      const fade = reveal?.fadeRef?.current;
      if (fade) {
        fade.style.transition = timing ? `opacity ${timing}` : "none";
        fade.style.opacity = String(p);
      }
    };
    const clear = () => {
      if (el) {
        el.style.transition = "";
        el.style.translate = "";
      }
      const fade = reveal?.fadeRef?.current;
      if (fade) {
        fade.style.transition = "";
        fade.style.opacity = "";
      }
    };

    const onStart = (e: TouchEvent) => {
      if (state === "settling") return;
      state = "idle";
      const t = e.touches[0];
      if (e.touches.length !== 1 || !t || t.clientX < EDGE_PX || t.clientX > window.innerWidth - EDGE_PX) return;
      if (canStart && !canStart()) return;
      if (e.target instanceof Element && e.target.closest("input, textarea, select, [contenteditable='true'], [data-swipe-ignore]")) return;
      if (inHorizontalScroller(e.target, root)) return;
      state = "pending";
      startX = lastX = t.clientX;
      startY = t.clientY;
      lastT = e.timeStamp;
      velocity = 0;
    };
    const onMove = (e: TouchEvent) => {
      if (state !== "pending" && state !== "drag") return;
      const t = e.touches[0];
      if (!t) return;
      const mx = t.clientX - startX;
      const my = t.clientY - startY;
      if (state === "pending") {
        if (Math.hypot(mx, my) < SLOP_PX) return;
        reveal = mx > 0 ? fromLeft : fromRight;
        if (!reveal || Math.abs(mx) < Math.abs(my) * 1.2) {
          state = "idle";
          return;
        }
        sign = mx > 0 ? 1 : -1;
        reveal.open();
        el = reveal.target.current;
        if (!el) {
          state = "idle";
          return;
        }
        width = el.offsetWidth || 1;
        state = "drag";
      }
      e.preventDefault();
      progress = Math.min(1, Math.max(0, (mx * sign) / width));
      const dt = e.timeStamp - lastT;
      if (dt > 0) velocity = 0.8 * (((t.clientX - lastX) * sign) / dt) + 0.2 * velocity;
      lastX = t.clientX;
      lastT = e.timeStamp;
      apply(progress, false);
    };
    const onEnd = () => {
      if (state !== "drag") {
        if (state !== "settling") state = "idle";
        return;
      }
      state = "settling";
      const opened = progress > DISMISS_FRACTION || velocity > FLICK_PX_PER_MS;
      const current = reveal;
      apply(opened ? 1 : 0, true);
      settleTimer = setTimeout(() => {
        clear();
        state = "idle";
        if (!opened) current?.cancel();
      }, reduceMotion ? 0 : SETTLE_MS);
    };

    root.addEventListener("touchstart", onStart, { passive: true });
    root.addEventListener("touchmove", onMove, { passive: false });
    root.addEventListener("touchend", onEnd);
    root.addEventListener("touchcancel", onEnd);
    return () => {
      clearTimeout(settleTimer);
      root.removeEventListener("touchstart", onStart);
      root.removeEventListener("touchmove", onMove);
      root.removeEventListener("touchend", onEnd);
      root.removeEventListener("touchcancel", onEnd);
    };
  }, [ref, active, config]);
}
