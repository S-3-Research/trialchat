"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type FocusEvent, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Info, Sparkles } from "lucide-react";
import type { GlossaryEntry } from "@/lib/glossary";
import { explainTargetFor, type ExplainTarget } from "@/components/assistant-ui/SelectionExplain";

/**
 * Plain-language explanation for a term — a fixed label (phase,
 * intervention type) or a dictionary match in free text (<GlossaryText>).
 *
 * - Mouse: hover shows it; a click passes through, so a term inside a
 *   clickable card still opens the card.
 * - Touch/pen: a tap toggles it (the tap doesn't reach the card); it stays
 *   until the next tap outside or Escape.
 * - Keyboard: shown while the trigger has visible focus.
 *
 * With `askText`, inside an explainable region (see SelectionExplain) the
 * bubble also offers "Explain with TrialChat" for that text, in the
 * region's context — so the bubble stays open briefly after the pointer
 * leaves the term, long enough to reach the button.
 *
 * `variant="text"` underlines inline text; `variant="icon"` renders an info
 * button, for places where tapping the text already does something (e.g. a
 * checkbox label). Portal-rendered like <Tooltip>, so overflow-hidden
 * ancestors don't clip it. Only one is open at a time.
 */

const HOVER_DELAY = 200;
const LEAVE_GRACE = 150;
const GAP = 8;
const EDGE = 8;

let closeActive: (() => void) | null = null;

export function GlossaryTerm({
  entry,
  children,
  variant = "text",
  askText,
  className = "",
}: {
  entry: GlossaryEntry | undefined;
  children?: ReactNode;
  variant?: "text" | "icon";
  askText?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  // Opened by a tap/click: stays until dismissed, and doesn't close on pointer leave.
  const [pinned, setPinned] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number; below: boolean } | null>(null);
  const [askTarget, setAskTarget] = useState<ExplainTarget | undefined>();
  const triggerRef = useRef<HTMLSpanElement | HTMLButtonElement | null>(null);
  const popRef = useRef<HTMLSpanElement>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pointerTypeRef = useRef<string>("mouse");
  const id = useId();

  const close = useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setOpen(false);
    setPinned(false);
    setPos(null);
  }, []);

  const show = useCallback(
    (pin: boolean) => {
      if (closeActive && closeActive !== close) closeActive();
      closeActive = close;
      setAskTarget(askText ? explainTargetFor(triggerRef.current) : undefined);
      setOpen(true);
      setPinned(pin);
    },
    [close, askText],
  );

  const place = useCallback(() => {
    const t = triggerRef.current;
    const p = popRef.current;
    if (!t || !p) return;
    const r = t.getBoundingClientRect();
    const pw = p.offsetWidth;
    const ph = p.offsetHeight;
    const below = r.bottom + GAP + ph <= window.innerHeight - EDGE || r.top - GAP - ph < EDGE;
    const top = below ? r.bottom + GAP : r.top - GAP - ph;
    const left = Math.min(Math.max(r.left + r.width / 2 - pw / 2, EDGE), window.innerWidth - pw - EDGE);
    setPos({ top, left, below });
  }, []);

  useLayoutEffect(() => {
    if (!open) return;
    place();
    window.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    return () => {
      window.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
    };
  }, [open, place]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: globalThis.PointerEvent) => {
      const target = e.target as Node;
      if (triggerRef.current?.contains(target) || popRef.current?.contains(target)) return;
      close();
    };
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("pointerdown", onPointerDown, true);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("keydown", onKey);
    };
  }, [open, close]);

  useEffect(
    () => () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      if (closeActive === close) closeActive = null;
    },
    [close],
  );

  if (!entry) return <>{children}</>;

  const onPointerEnter = (e: PointerEvent) => {
    if (e.pointerType !== "mouse" || e.buttons !== 0 || pinned) return;
    // Mid drag-select (see SelectionExplain): don't cover the selection.
    const sel = window.getSelection();
    if (sel && !sel.isCollapsed) return;
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => show(false), HOVER_DELAY);
  };
  const onPointerLeave = (e: PointerEvent) => {
    if (e.pointerType !== "mouse" || pinned) return;
    if (!askTarget) return close();
    // Re-entering the bubble (a React child via the portal) fires onPointerEnter here, which cancels this.
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(close, LEAVE_GRACE);
  };
  const toggle = () => (open && pinned ? close() : show(true));
  const onClick = (e: MouseEvent) => {
    // A mouse click on inline text belongs to whatever contains it (e.g. opening the card).
    if (variant === "text" && pointerTypeRef.current === "mouse") return;
    e.preventDefault();
    e.stopPropagation();
    toggle();
  };
  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    e.preventDefault();
    e.stopPropagation();
    toggle();
  };
  const triggerProps = {
    onPointerDown: (e: PointerEvent) => {
      pointerTypeRef.current = e.pointerType;
    },
    onPointerEnter,
    onPointerLeave,
    onClick,
    onKeyDown,
    onFocus: (e: FocusEvent<HTMLElement>) => {
      if (e.currentTarget.matches(":focus-visible")) show(false);
    },
    onBlur: () => {
      if (!pinned) close();
    },
    "aria-describedby": open ? id : undefined,
  };

  const popover =
    open &&
    createPortal(
      <span
        ref={popRef}
        id={id}
        role={askTarget ? "dialog" : "tooltip"}
        aria-label={askTarget ? entry.term : undefined}
        className={`fixed z-[200] block w-max max-w-[min(18rem,calc(100vw-1rem))] ${pinned || askTarget ? "pointer-events-auto" : "pointer-events-none"}`}
        style={pos ? { top: pos.top, left: pos.left } : { top: 0, left: 0, visibility: "hidden" }}
        // Portal events still bubble through the React tree — keep taps on the bubble from toggling it or opening the card.
        onClick={(e) => e.stopPropagation()}
      >
        <span
          className="block rounded-xl border border-slate-200/80 dark:border-slate-700/70 bg-white dark:bg-slate-900 px-3 py-2.5 text-left shadow-[0_12px_32px_-8px_rgba(30,41,59,0.25)] dark:shadow-[0_12px_32px_-8px_rgba(0,0,0,0.6)] animate-tooltip-in"
          style={{ transformOrigin: pos?.below === false ? "bottom center" : "top center" }}
        >
          <span className="block text-[13px] font-semibold leading-snug text-slate-900 dark:text-white">{entry.term}</span>
          <span className="mt-1 block text-[13px] font-normal leading-normal text-slate-600 dark:text-slate-300 whitespace-normal">
            {entry.definition}
          </span>
          {askTarget && askText && (
            <button
              type="button"
              onClick={() => {
                askTarget.send(askText);
                close();
              }}
              className="mt-2 -mx-1.5 -mb-1 flex items-center gap-1.5 rounded-lg px-1.5 py-1 [@media(hover:none)]:py-2 text-[13px] font-medium text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-500/10 transition-colors"
            >
              <Sparkles className="h-3.5 w-3.5" strokeWidth={2} aria-hidden />
              Explain with TrialChat
            </button>
          )}
        </span>
      </span>,
      document.body,
    );

  if (variant === "icon") {
    return (
      <button
        type="button"
        ref={(el) => {
          triggerRef.current = el;
        }}
        aria-label={`What does “${entry.term}” mean?`}
        className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-slate-400 dark:text-slate-500 hover:text-slate-600 dark:hover:text-slate-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50 ${className}`}
        {...triggerProps}
      >
        <Info className="h-3.5 w-3.5" strokeWidth={2} aria-hidden />
        {popover}
      </button>
    );
  }

  return (
    <span
      ref={(el) => {
        triggerRef.current = el;
      }}
      role="button"
      tabIndex={0}
      className={`cursor-help underline decoration-dotted decoration-slate-400/80 dark:decoration-slate-500 underline-offset-[3px] focus-visible:outline-none focus-visible:rounded-sm focus-visible:ring-2 focus-visible:ring-blue-500/50 ${className}`}
      {...triggerProps}
    >
      {children}
      {popover}
    </span>
  );
}
