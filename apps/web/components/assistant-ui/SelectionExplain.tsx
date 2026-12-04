"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FC } from "react";
import { createPortal } from "react-dom";
import { Sparkles } from "lucide-react";

/**
 * "Explain with TrialChat": select text inside a registered region (a chat
 * answer, a trial card, the trial details sheet) and a small floating button
 * offers to send it as a question. Each region decides how its question is
 * sent (chat thread, trial-scoped `trial_qa`, a new scoped conversation on
 * /bookmarks), so the button itself needs no chat runtime and is mounted once
 * for all pages (see app/(trial-chat)/layout.tsx).
 */

export type ExplainTarget = {
  /** Sends the selected (whitespace-collapsed, length-capped) text. */
  send: (text: string) => void;
  /** e.g. while a chat answer is in flight. */
  disabled?: boolean;
};

const SCOPE_ATTR = "data-explain-scope";
const registry = new WeakMap<Element, () => ExplainTarget | undefined>();

/** Returns a ref callback that marks its element as an explainable region. */
export function useExplainScope(target: ExplainTarget | undefined) {
  const targetRef = useRef(target);
  useLayoutEffect(() => {
    targetRef.current = target;
  });
  return useCallback((el: HTMLElement | null) => {
    if (!el) return;
    el.setAttribute(SCOPE_ATTR, "");
    registry.set(el, () => targetRef.current);
  }, []);
}

/** True while there's a text selection inside `el` — lets a clickable container skip the click that ends a drag-select. */
export function hasSelectionWithin(el: Element | null) {
  const sel = typeof window === "undefined" ? null : window.getSelection();
  return !!el && !!sel && !sel.isCollapsed && sel.toString().trim() !== "" && !!sel.anchorNode && el.contains(sel.anchorNode);
}

const MIN_CHARS = 3;
const MAX_CHARS = 800;
const EDGE = 8;
const OFFSET = 10;

type Anchor = {
  text: string;
  target: ExplainTarget;
  /** Horizontal center of the line the button points at. */
  x: number;
  top: number;
  bottom: number;
};

function scopeOf(node: Node | null): Element | null {
  const el = node instanceof Element ? node : node?.parentElement;
  return el?.closest(`[${SCOPE_ATTR}]`) ?? null;
}

/** The enabled explain target of the region containing `node` (e.g. for a glossary term's "Explain" action). */
export function explainTargetFor(node: Node | null): ExplainTarget | undefined {
  const scope = scopeOf(node);
  const target = scope ? registry.get(scope)?.() : undefined;
  return target && !target.disabled ? target : undefined;
}

function readSelection(): Anchor | null {
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || sel.rangeCount === 0) return null;
  const scope = scopeOf(sel.anchorNode);
  if (!scope || scope !== scopeOf(sel.focusNode)) return null;
  const target = registry.get(scope)?.();
  if (!target || target.disabled) return null;
  const text = sel.toString().replace(/\s+/g, " ").trim();
  if (text.length < MIN_CHARS) return null;
  const range = sel.getRangeAt(0);
  const rects = Array.from(range.getClientRects()).filter((r) => r.width > 0);
  if (rects.length === 0) return null;
  // Point at the line where the drag ended (first line when selecting
  // upwards), so the button sits next to the pointer, not far above it.
  const backwards = sel.anchorNode === range.endContainer && sel.anchorOffset === range.endOffset && !(sel.anchorNode === sel.focusNode && sel.anchorOffset === sel.focusOffset);
  const line = backwards ? rects[0] : rects[rects.length - 1];
  if (line.bottom < 0 || line.top > window.innerHeight) return null;
  return {
    text: text.length > MAX_CHARS ? `${text.slice(0, MAX_CHARS)}…` : text,
    target,
    x: line.left + line.width / 2,
    top: line.top,
    bottom: line.bottom,
  };
}

const GLASS =
  "border-slate-200/80 dark:border-slate-700/70 bg-white/85 dark:bg-slate-900/85 backdrop-blur-xl backdrop-saturate-150 [@media(prefers-reduced-transparency:reduce)]:bg-white dark:[@media(prefers-reduced-transparency:reduce)]:bg-slate-900";

const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

export const SelectionExplain: FC = () => {
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const [pos, setPos] = useState<{ left: number; top: number; above: boolean; arrowX: number } | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const anchorRef = useRef(anchor);
  useLayoutEffect(() => {
    anchorRef.current = anchor;
  }, [anchor]);

  const send = useCallback(() => {
    const a = anchorRef.current;
    if (!a || a.target.disabled) return;
    a.target.send(a.text);
    window.getSelection()?.removeAllRanges();
    setAnchor(null);
  }, []);

  useEffect(() => {
    // Desktop only for now: touch browsers show their own selection menu.
    if (!window.matchMedia("(pointer: fine)").matches) return;
    const refresh = () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      // Let the browser settle the selection (e.g. double/triple-click) first.
      timerRef.current = setTimeout(() => setAnchor(readSelection()), 10);
    };
    // Hide while a new selection is being dragged out.
    const onMouseDown = (e: MouseEvent) => {
      if (!buttonRef.current?.contains(e.target as Node)) setAnchor(null);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (!anchorRef.current) return;
      if (e.key === "Escape") return setAnchor(null);
      if (e.key === "Enter" && (isMac ? e.metaKey : e.ctrlKey)) {
        e.preventDefault();
        send();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.shiftKey || e.key === "Shift") refresh();
    };
    const onSelectionChange = () => {
      const sel = window.getSelection();
      if (!sel || sel.isCollapsed) setAnchor(null);
    };
    const onViewportChange = () => setAnchor((prev) => (prev ? readSelection() : prev));
    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("mouseup", refresh);
    document.addEventListener("keydown", onKeyDown);
    document.addEventListener("keyup", onKeyUp);
    document.addEventListener("selectionchange", onSelectionChange);
    window.addEventListener("scroll", onViewportChange, true);
    window.addEventListener("resize", onViewportChange);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("mouseup", refresh);
      document.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("keyup", onKeyUp);
      document.removeEventListener("selectionchange", onSelectionChange);
      window.removeEventListener("scroll", onViewportChange, true);
      window.removeEventListener("resize", onViewportChange);
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [send]);

  // Measure, then clamp into the viewport; the arrow keeps pointing at the selection.
  useLayoutEffect(() => {
    const el = buttonRef.current;
    if (!anchor || !el) return setPos(null);
    const { width, height } = el.getBoundingClientRect();
    const left = Math.min(Math.max(EDGE, anchor.x - width / 2), window.innerWidth - width - EDGE);
    const above = anchor.top - OFFSET - height >= EDGE;
    const top = above ? anchor.top - OFFSET - height : anchor.bottom + OFFSET;
    const arrowX = Math.min(Math.max(16, anchor.x - left), width - 16);
    setPos({ left, top, above, arrowX });
  }, [anchor]);

  if (!anchor || typeof document === "undefined") return null;

  return createPortal(
    <button
      ref={buttonRef}
      type="button"
      // Pressing must not clear the selection being explained.
      onMouseDown={(e) => e.preventDefault()}
      onClick={send}
      style={{
        left: pos?.left ?? 0,
        top: pos?.top ?? 0,
        visibility: pos ? "visible" : "hidden",
        transformOrigin: pos ? `${pos.arrowX}px ${pos.above ? "100%" : "0%"}` : undefined,
      }}
      className={`group/explain fixed z-[200] flex h-9 items-center gap-2 whitespace-nowrap rounded-full border pl-3 pr-1.5 text-[13px] font-medium text-slate-700 dark:text-slate-200 shadow-[0_12px_32px_-8px_rgba(30,41,59,0.28)] dark:shadow-[0_12px_32px_-8px_rgba(0,0,0,0.6)] animate-explain-in transition-[scale] duration-150 ease-out active:scale-[0.97] ${GLASS}`}
    >
      <Sparkles className="h-4 w-4 text-blue-600 dark:text-blue-400" strokeWidth={2} />
      Explain with TrialChat
      <kbd className="rounded-md bg-slate-100 dark:bg-slate-800 group-hover/explain:bg-slate-200/70 dark:group-hover/explain:bg-slate-700 px-1.5 py-0.5 font-sans text-[11px] font-medium text-slate-400 dark:text-slate-500 transition-colors">
        {isMac ? "⌘↵" : "Ctrl ↵"}
      </kbd>
      {pos && (
        <span
          aria-hidden
          style={{ left: pos.arrowX }}
          // Only the half outside the pill is drawn, so the translucent fills don't stack.
          className={`absolute h-2.5 w-2.5 -translate-x-1/2 rotate-45 ${GLASS} ${
            pos.above
              ? "-bottom-[5.5px] border-r border-b [clip-path:polygon(100%_0,100%_100%,0_100%)]"
              : "-top-[5.5px] border-l border-t [clip-path:polygon(0_0,100%_0,0_100%)]"
          }`}
        />
      )}
    </button>,
    document.body,
  );
};
