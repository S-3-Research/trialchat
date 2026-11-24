"use client";
import { useEffect, useRef, useState, type RefObject } from "react";

const BAR_COUNT = 12;
const HIDE_AFTER_MS = 1200;

/**
 * ChatGPT-style floating scroll indicator: a fixed-height column of short,
 * translucent grey bars, vertically centered on the right edge, with the
 * bars covering the visible range drawn darker/longer. Hidden at rest —
 * fades in while `target` scrolls and out shortly after scrolling stops
 * (stays while hovered, so a bar can be clicked to jump there). Replaces
 * the native scrollbar on `target` (pair it with the `.bar-scroll` class,
 * which hides it); wheel/trackpad/keyboard scrolling is untouched.
 *
 * Must be placed inside a positioned (non-scrolling) ancestor of `target`.
 */
export function BarScrollIndicator({
  target,
  className = "",
}: {
  target: RefObject<HTMLElement | null>;
  className?: string;
}) {
  const [range, setRange] = useState({ scrollable: false, start: 0, end: 1 });
  const [scrolling, setScrolling] = useState(false);
  const [hovered, setHovered] = useState(false);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const selfRef = useRef<HTMLDivElement>(null);
  // Vertical center, in px from the positioned parent's top. Centered on the
  // whole surrounding panel card ([data-panel-card], header included) when
  // there is one, otherwise on the parent itself.
  const [centerY, setCenterY] = useState<number | null>(null);

  useEffect(() => {
    const el = target.current;
    if (!el) return;
    let frame = 0;
    const measure = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const { scrollTop, scrollHeight, clientHeight } = el;
        const scrollable = scrollHeight > clientHeight + 1;
        const start = scrollable ? scrollTop / scrollHeight : 0;
        const end = scrollable ? (scrollTop + clientHeight) / scrollHeight : 1;
        setRange((prev) =>
          prev.scrollable === scrollable && Math.abs(prev.start - start) < 0.002 && Math.abs(prev.end - end) < 0.002
            ? prev
            : { scrollable, start, end }
        );
      });
    };
    const onScroll = () => {
      measure();
      setScrolling(true);
      clearTimeout(hideTimer.current);
      hideTimer.current = setTimeout(() => setScrolling(false), HIDE_AFTER_MS);
    };
    const place = () => {
      const parent = selfRef.current?.offsetParent as HTMLElement | null;
      if (!parent) return;
      const card = parent.closest<HTMLElement>("[data-panel-card]") ?? parent;
      const c = card.getBoundingClientRect();
      const p = parent.getBoundingClientRect();
      setCenterY(Math.round(c.top + c.height / 2 - p.top));
    };
    const onResize = () => {
      measure();
      place();
    };
    measure();
    place();
    el.addEventListener("scroll", onScroll, { passive: true });
    const ro = new ResizeObserver(onResize);
    ro.observe(el);
    const card = el.closest("[data-panel-card]");
    if (card) ro.observe(card);
    // Content height changes (cards loading, messages streaming) don't
    // resize the scroll container itself, so watch its children too.
    const mo = new MutationObserver(measure);
    mo.observe(el, { childList: true, subtree: true });
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(hideTimer.current);
      el.removeEventListener("scroll", onScroll);
      ro.disconnect();
      mo.disconnect();
    };
  }, [target]);

  const visible = range.scrollable && (scrolling || hovered);
  const jumpTo = (fraction: number) => {
    const el = target.current;
    if (!el) return;
    el.scrollTo({ top: fraction * el.scrollHeight - el.clientHeight / 2, behavior: "smooth" });
  };

  return (
    <div
      ref={selfRef}
      aria-hidden
      style={centerY === null ? undefined : { top: centerY }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className={`absolute right-1 top-1/2 -translate-y-1/2 z-10 w-2.5 flex flex-col items-end transition-opacity duration-200 ${
        visible ? "opacity-100" : "opacity-0 pointer-events-none"
      } ${className}`}
    >
      {/* The container stays mounted (it's measured for centering); the
          bars only exist when there's something to scroll. */}
      {range.scrollable && Array.from({ length: BAR_COUNT }, (_, i) => {
        // A bar is "in view" if its slice of the content overlaps the visible range.
        const sliceStart = i / BAR_COUNT;
        const sliceEnd = (i + 1) / BAR_COUNT;
        const active = sliceEnd > range.start && sliceStart < range.end;
        return (
          // 10px-tall hit area (the visible bar is 2px) so bars are clickable.
          <button
            key={i}
            type="button"
            tabIndex={-1}
            onClick={() => jumpTo((sliceStart + sliceEnd) / 2)}
            className="group h-2.5 w-2.5 flex items-center justify-end"
          >
            <span
              className={`h-0.5 rounded-full transition-[width,background-color] duration-150 ${
                active
                  ? "w-2.5 bg-slate-400/80 dark:bg-slate-400/70"
                  : "w-1.5 bg-slate-300/70 dark:bg-slate-600/60 group-hover:bg-slate-400/60"
              }`}
            />
          </button>
        );
      })}
    </div>
  );
}
