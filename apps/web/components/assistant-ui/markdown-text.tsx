"use client";

import { memo, useCallback, useRef, useState, type ComponentPropsWithoutRef } from "react";
import { useAuiState } from "@assistant-ui/react";
import {
  MarkdownTextPrimitive,
  unstable_memoizeMarkdownComponents as memoizeMarkdownComponents,
} from "@assistant-ui/react-markdown";
import remarkGfm from "remark-gfm";
import { Maximize2, MoveHorizontal } from "lucide-react";
import { Tooltip } from "@/components/ui/Tooltip";
import { GlossaryTerm } from "@/components/ui/GlossaryTerm";
import { buildTrackedUrl } from "@/lib/trackLink";
import { glossaryEntryByTerm } from "@/lib/glossary";
import { GLOSSARY_ATTR, rehypeGlossary } from "@/lib/rehypeGlossary";
import { useChatWiden } from "@/components/assistant-ui/chatLayoutContext";

/**
 * Markdown renderer for assistant messages, wired into
 * `MessagePrimitive.Content`'s `components.Text` slot (see thread.tsx).
 * Styling follows the "calm clinical assistant" design system: dark navy
 * headings, semibold field labels, thin light-gray dividers, simple
 * bullet-based metadata.
 *
 * Dictionary terms (lib/glossary.ts) get hover/tap explanations once the
 * answer has finished streaming — marking them mid-stream would make
 * underlines flicker in and out as the text grows.
 */
const REMARK_PLUGINS = [remarkGfm];
const REHYPE_GLOSSARY = [rehypeGlossary];
const NO_REHYPE: typeof REHYPE_GLOSSARY = [];

const MarkdownTextImpl = () => {
  const streaming = useAuiState((s) => s.message.status?.type === "running");
  return (
    <MarkdownTextPrimitive
      remarkPlugins={REMARK_PLUGINS}
      rehypePlugins={streaming ? NO_REHYPE : REHYPE_GLOSSARY}
      className="aui-md"
      components={defaultComponents}
    />
  );
};

export const MarkdownText = memo(MarkdownTextImpl);

/**
 * Wide tables (e.g. multi-trial comparisons in the narrow chat column) size
 * columns to their content (capped, see TABLE_CELL_CLS) and scroll
 * horizontally instead of squeezing every cell. The first column — usually
 * the row label ("Phase", "Location") — stays pinned while scrolling; it
 * gets an opaque tint since the chat card's own background is translucent
 * in dark mode. The trailing edge fades out while more columns are hidden
 * to the right.
 *
 * The native scrollbar is replaced by a thin custom thumb: Chrome doesn't
 * reliably repaint `::-webkit-scrollbar` on a parent `:hover`, so a
 * hover-revealed native bar would only sometimes appear.
 */
// Table is `w-max`, so each column sizes to its content; this wrapper caps
// long-text columns (and floors tiny ones) so they wrap at a readable width.
const TABLE_CELL_CLS = "min-w-[4rem] max-w-[18rem]";
const TABLE_SCROLLER_ATTR = "data-table-scroller";
const THUMB_HIDE_AFTER_MS = 1000;
const WHEEL_GESTURE_GAP_MS = 250;

/**
 * A vertical wheel over a wide table scrolls it horizontally — but only when
 * the wheel gesture *started* over that table, so scrolling down the chat
 * doesn't get captured by a table passing under the cursor. Tracked once,
 * at window level (capture phase runs before the table's own listener).
 */
const wheelGesture = { lastAt: -Infinity, owner: null as Element | null };
if (typeof window !== "undefined") {
  window.addEventListener(
    "wheel",
    (e) => {
      if (e.timeStamp - wheelGesture.lastAt > WHEEL_GESTURE_GAP_MS) {
        wheelGesture.owner = (e.target as Element | null)?.closest?.(`[${TABLE_SCROLLER_ATTR}]`) ?? null;
      }
      wheelGesture.lastAt = e.timeStamp;
    },
    { capture: true, passive: true },
  );
}

type ScrollMetrics = { left: boolean; right: boolean; thumbLeft: number; thumbWidth: number };

function ScrollableTable({ className, ...props }: ComponentPropsWithoutRef<"table">) {
  const [metrics, setMetrics] = useState<ScrollMetrics>({ left: false, right: false, thumbLeft: 0, thumbWidth: 0 });
  const [hovered, setHovered] = useState(false);
  const [scrolling, setScrolling] = useState(false);
  const [dragging, setDragging] = useState(false);
  const scrollerEl = useRef<HTMLDivElement | null>(null);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const drag = useRef<{ x: number; scrollLeft: number } | null>(null);
  const chatWiden = useChatWiden();

  const update = useCallback((el: HTMLElement) => {
    const { scrollLeft, scrollWidth, clientWidth } = el;
    const overflowing = scrollWidth > clientWidth + 1;
    const next: ScrollMetrics = {
      left: scrollLeft > 0,
      right: scrollLeft + clientWidth < scrollWidth - 1,
      thumbWidth: overflowing ? Math.max(24, (clientWidth / scrollWidth) * clientWidth) : 0,
      thumbLeft: overflowing ? (scrollLeft / (scrollWidth - clientWidth)) * (clientWidth - Math.max(24, (clientWidth / scrollWidth) * clientWidth)) : 0,
    };
    setMetrics((prev) =>
      prev.left === next.left &&
      prev.right === next.right &&
      Math.abs(prev.thumbLeft - next.thumbLeft) < 0.5 &&
      Math.abs(prev.thumbWidth - next.thumbWidth) < 0.5
        ? prev
        : next,
    );
  }, []);

  // Callback ref (not useRef + effect): the markdown renderer can replace
  // this DOM node while keeping the component instance, which would leave
  // effect-bound listeners attached to a detached element.
  const scrollerRef = useCallback(
    (el: HTMLDivElement | null) => {
      scrollerEl.current = el;
      if (!el) return;
      update(el);
      const ro = new ResizeObserver(() => update(el));
      ro.observe(el);
      if (el.firstElementChild) ro.observe(el.firstElementChild);

      const onWheel = (e: WheelEvent) => {
        if (e.shiftKey || e.ctrlKey || wheelGesture.owner !== el) return;
        // Horizontal-dominant input (trackpad swipe) already scrolls natively.
        if (Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
        const max = el.scrollWidth - el.clientWidth;
        if (max <= 1) return;
        const dy = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * el.clientWidth : e.deltaY;
        // At either end, let the wheel fall through to the chat's own scroll.
        if ((dy < 0 && el.scrollLeft <= 0) || (dy > 0 && el.scrollLeft >= max - 1)) return;
        e.preventDefault();
        el.scrollLeft += dy;
      };
      el.addEventListener("wheel", onWheel, { passive: false });
      return () => {
        ro.disconnect();
        el.removeEventListener("wheel", onWheel);
      };
    },
    [update],
  );

  const onScroll = (e: React.UIEvent<HTMLDivElement>) => {
    update(e.currentTarget);
    setScrolling(true);
    clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setScrolling(false), THUMB_HIDE_AFTER_MS);
  };

  const onThumbPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = scrollerEl.current;
    if (!el) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, scrollLeft: el.scrollLeft };
    setDragging(true);
  };
  const onThumbPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = scrollerEl.current;
    if (!el || !drag.current) return;
    const track = el.clientWidth - metrics.thumbWidth;
    if (track <= 0) return;
    el.scrollLeft = drag.current.scrollLeft + ((e.clientX - drag.current.x) / track) * (el.scrollWidth - el.clientWidth);
  };
  const endDrag = () => {
    drag.current = null;
    setDragging(false);
  };

  const thumbVisible = metrics.thumbWidth > 0 && (hovered || scrolling || dragging);

  return (
    <div
      data-scrolled={metrics.left || undefined}
      onPointerEnter={(e) => e.pointerType === "mouse" && setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      className="group/table relative mb-3 pb-2 last:mb-0"
    >
      <div
        ref={scrollerRef}
        {...{ [TABLE_SCROLLER_ATTR]: "" }}
        onScroll={onScroll}
        className={cx(
          "no-scrollbar overflow-x-auto overscroll-x-contain",
          metrics.right && "[mask-image:linear-gradient(to_right,black_calc(100%-2.5rem),transparent)]",
        )}
      >
        <table
          className={cx(
            "w-max min-w-full border-separate border-spacing-0 text-sm",
            "[&_tr>*:first-child]:sticky [&_tr>*:first-child]:left-0 [&_tr>*:first-child]:z-10 [&_tr>*:first-child>div]:max-w-[10rem]",
            "[&_tr>*:first-child]:bg-slate-100 dark:[&_tr>*:first-child]:bg-slate-800",
            "[&_tr>*:first-child]:transition-shadow group-data-[scrolled]/table:[&_tr>*:first-child]:shadow-[4px_0_6px_-4px_rgba(15,23,42,0.25)] dark:group-data-[scrolled]/table:[&_tr>*:first-child]:shadow-[4px_0_6px_-4px_rgba(0,0,0,0.6)]",
            className,
          )}
          {...props}
        />
      </div>
      {chatWiden && metrics.thumbWidth > 0 && (
        // Sits over the faded trailing edge, where hidden columns are hinted.
        <div className="absolute right-1 top-1 z-20">
          <Tooltip label={chatWiden.action === "widen" ? "Widen chat to see more columns" : "Expand chat"}>
            <button
              type="button"
              onClick={chatWiden.widen}
              aria-label={chatWiden.action === "widen" ? "Widen chat to see more columns" : "Expand chat"}
              className={cx(
                "flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200/80 bg-white/90 text-slate-500 shadow-sm backdrop-blur-sm transition-[opacity,color,background-color] duration-150",
                "hover:bg-white hover:text-slate-800 dark:border-slate-700/70 dark:bg-slate-900/90 dark:text-slate-400 dark:hover:bg-slate-900 dark:hover:text-slate-100",
                "opacity-70 group-hover/table:opacity-100 focus-visible:opacity-100",
              )}
            >
              {chatWiden.action === "widen" ? <MoveHorizontal className="h-4 w-4" strokeWidth={2} /> : <Maximize2 className="h-3.5 w-3.5" strokeWidth={2} />}
            </button>
          </Tooltip>
        </div>
      )}
      {metrics.thumbWidth > 0 && (
        // 8px-tall hit area around a 4px visible thumb.
        <div
          aria-hidden
          onPointerDown={onThumbPointerDown}
          onPointerMove={onThumbPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
          className={cx(
            "group/thumb absolute bottom-0 flex h-2 cursor-default items-center transition-opacity duration-200",
            thumbVisible ? "opacity-100" : "pointer-events-none opacity-0",
          )}
          style={{ width: metrics.thumbWidth, transform: `translateX(${metrics.thumbLeft}px)` }}
        >
          <div
            className={cx(
              "h-1 w-full rounded-full transition-colors",
              dragging
                ? "bg-slate-400/70 dark:bg-slate-500/80"
                : "bg-slate-400/40 group-hover/thumb:bg-slate-400/60 dark:bg-slate-500/50 dark:group-hover/thumb:bg-slate-500/70",
            )}
          />
        </div>
      )}
    </div>
  );
}

const defaultComponents = memoizeMarkdownComponents({
  h1: ({ className, ...props }) => (
    <h1
      className={cx(
        "mt-4 mb-2 scroll-m-20 text-lg font-semibold text-slate-800 dark:text-slate-100 first:mt-0",
        className,
      )}
      {...props}
    />
  ),
  h2: ({ className, ...props }) => (
    <h2
      className={cx(
        "mt-4 mb-2 scroll-m-20 text-base font-semibold text-slate-800 dark:text-slate-100 first:mt-0",
        className,
      )}
      {...props}
    />
  ),
  h3: ({ className, ...props }) => (
    <h3
      className={cx(
        "mt-3 mb-1.5 scroll-m-20 text-base font-semibold text-slate-800 dark:text-slate-100 first:mt-0",
        className,
      )}
      {...props}
    />
  ),
  p: ({ className, ...props }) => (
    <p
      className={cx("mb-3 leading-[1.6] last:mb-0", className)}
      {...props}
    />
  ),
  a: ({ className, href, ...props }) => (
    <a
      className={cx(
        "font-medium text-blue-600 underline underline-offset-2 hover:text-blue-700 dark:text-blue-400 dark:hover:text-blue-300",
        className,
      )}
      target="_blank"
      rel="noreferrer"
      {...props}
      href={href ? buildTrackedUrl(href, { cta: "chat-markdown-link" }) : href}
    />
  ),
  ul: ({ className, ...props }) => (
    <ul
      className={cx("mb-3 ml-5 list-disc space-y-1 last:mb-0", className)}
      {...props}
    />
  ),
  ol: ({ className, ...props }) => (
    <ol
      className={cx("mb-3 ml-5 list-decimal space-y-1 last:mb-0", className)}
      {...props}
    />
  ),
  li: ({ className, ...props }) => (
    <li className={cx("leading-[1.6] pl-1", className)} {...props} />
  ),
  strong: ({ className, ...props }) => (
    <strong
      className={cx("font-semibold text-slate-800 dark:text-slate-100", className)}
      {...props}
    />
  ),
  em: ({ className, ...props }) => (
    <em className={cx("italic", className)} {...props} />
  ),
  span: ({ children, ...props }) => {
    const term = (props as Record<string, unknown>)[GLOSSARY_ATTR];
    const entry = typeof term === "string" ? glossaryEntryByTerm(term) : undefined;
    if (!entry) return <span {...props}>{children}</span>;
    return (
      <GlossaryTerm entry={entry} askText={typeof children === "string" ? children : entry.term}>
        {children}
      </GlossaryTerm>
    );
  },
  hr: ({ className, ...props }) => (
    <hr
      className={cx("my-4 border-t border-slate-200 dark:border-slate-700", className)}
      {...props}
    />
  ),
  blockquote: ({ className, ...props }) => (
    <blockquote
      className={cx(
        "mb-3 border-l-2 border-slate-200 pl-3 text-slate-500 last:mb-0 dark:border-slate-700 dark:text-slate-400",
        className,
      )}
      {...props}
    />
  ),
  table: ScrollableTable,
  th: ({ className, children, ...props }) => (
    <th
      className={cx(
        "border-b border-slate-200 px-2 py-1.5 text-left align-bottom font-semibold text-slate-700 dark:border-slate-700 dark:text-slate-200",
        className,
      )}
      {...props}
    >
      <div className={TABLE_CELL_CLS}>{children}</div>
    </th>
  ),
  td: ({ className, children, ...props }) => (
    <td
      className={cx(
        "border-b border-slate-100 px-2 py-1.5 align-top dark:border-slate-800",
        className,
      )}
      {...props}
    >
      <div className={TABLE_CELL_CLS}>{children}</div>
    </td>
  ),
  code: ({ className, ...props }) => (
    <code
      className={cx(
        "rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs text-slate-700 dark:bg-slate-800 dark:text-slate-200",
        className,
      )}
      {...props}
    />
  ),
  pre: ({ className, ...props }) => (
    <pre
      className={cx(
        "mb-3 overflow-x-auto rounded-xl bg-slate-900 p-3 text-xs text-slate-100 last:mb-0",
        className,
      )}
      {...props}
    />
  ),
});

function cx(...classes: Array<string | undefined | false>) {
  return classes.filter(Boolean).join(" ");
}
