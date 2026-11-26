"use client";

import { createContext, useCallback, useContext, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { Check, Info } from "lucide-react";

/*
 * App-wide short confirmations, stacked like the page FloatingBars (same
 * shape family, tinted per variant).
 *
 * Position rule: a toast belongs to the surface that triggered it. Each
 * surface (Trial Panel list, details sheet, Bookmarks page…) wraps itself in
 * a <ToastScope name> and renders a <ToastSlot /> in its own bottom floating
 * stack, so the toast sits centered on that surface, above its bottom dock
 * (ask box, action bar) by layout — never by measuring. `notify()` from
 * inside a scope (via `useNotify`) lands in that scope's slot; a scope with
 * no active slot falls back to the viewport-level slot in the root layout.
 *
 * Only one toast exists at a time: a new one replaces the current one in
 * place (text cross-fades; the surface doesn't slide in again).
 */

export type ToastVariant = "success" | "info";
export type ToastAction = { label: string; onClick: () => void };
export type NotifyOptions = {
  variant?: ToastVariant;
  /** Target surface; defaults to the caller's ToastScope (useNotify) or "global". */
  scope?: string;
  action?: ToastAction;
  duration?: number;
};

type ToastData = { id: number; message: string; variant: ToastVariant; action?: ToastAction; scope: string };

const GLOBAL_SCOPE = "global";
const DURATION_MS = 2400;
const ACTION_DURATION_MS = 5000;
const EXIT_MS = 150;

// Same shape/blur/shadow family as the page FloatingBars, but tinted per
// variant so it stands out on the app's white panels, with a solid status dot.
const SURFACE = "rounded-2xl border backdrop-blur shadow-xl shadow-slate-900/15 dark:shadow-black/40";
const VARIANT_STYLES: Record<ToastVariant, { surface: string; dot: string; text: string; action: string }> = {
  success: {
    surface: "bg-emerald-50/95 border-emerald-200/90 dark:bg-slate-800/95 dark:border-emerald-400/30",
    dot: "bg-emerald-500",
    text: "text-emerald-950 dark:text-slate-100",
    action: "text-emerald-700 hover:bg-emerald-100 dark:text-emerald-300 dark:hover:bg-emerald-400/10",
  },
  info: {
    surface: "bg-blue-50/95 border-blue-200/90 dark:bg-slate-800/95 dark:border-blue-400/30",
    dot: "bg-blue-500",
    text: "text-blue-950 dark:text-slate-100",
    action: "text-blue-700 hover:bg-blue-100 dark:text-blue-300 dark:hover:bg-blue-400/10",
  },
};

let current: ToastData | null = null;
let seq = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();
const activeSlots = new Map<string, number>();

const emit = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
const getCurrent = () => current;

export function dismissToast() {
  clearTimeout(timer);
  if (!current) return;
  current = null;
  emit();
}

export function notify(message: string, { variant = "success", scope = GLOBAL_SCOPE, action, duration }: NotifyOptions = {}) {
  clearTimeout(timer);
  current = { id: ++seq, message, variant, action, scope: activeSlots.get(scope) ? scope : GLOBAL_SCOPE };
  emit();
  timer = setTimeout(dismissToast, duration ?? (action ? ACTION_DURATION_MS : DURATION_MS));
}

/** The toast currently on screen, if any — e.g. to pad a page while it's shown. */
export function useCurrentToast() {
  return useSyncExternalStore(subscribe, getCurrent, () => null);
}

const ScopeContext = createContext(GLOBAL_SCOPE);

export function ToastScope({ name, children }: { name: string; children: ReactNode }) {
  return <ScopeContext.Provider value={name}>{children}</ScopeContext.Provider>;
}

/** `notify` aimed at the nearest ToastScope. */
export function useNotify() {
  const scope = useContext(ScopeContext);
  return useCallback((message: string, opts?: NotifyOptions) => notify(message, { scope, ...opts }), [scope]);
}

/**
 * Where the current ToastScope's toasts render. Place it in the surface's
 * bottom floating stack (absolute/fixed container with pointer-events-none).
 * `active={false}` (e.g. a parked, closed sheet) hands its toasts to the
 * global fallback.
 */
export function ToastSlot({ active = true }: { active?: boolean }) {
  const scope = useContext(ScopeContext);
  useEffect(() => {
    if (!active) return;
    activeSlots.set(scope, (activeSlots.get(scope) ?? 0) + 1);
    return () => {
      const n = (activeSlots.get(scope) ?? 1) - 1;
      if (n > 0) activeSlots.set(scope, n);
      else activeSlots.delete(scope);
    };
  }, [scope, active]);

  const toast = useCurrentToast();
  const mine = active && toast?.scope === scope ? toast : null;
  // Keep the last toast mounted briefly so it can fade out.
  const [last, setLast] = useState<ToastData | null>(null);
  if (mine && mine !== last) setLast(mine);
  useEffect(() => {
    if (mine || !last) return;
    const t = setTimeout(() => setLast(null), EXIT_MS);
    return () => clearTimeout(t);
  }, [mine, last]);

  const shown = mine ?? last;
  const Icon = shown?.variant === "info" ? Info : Check;
  const v = VARIANT_STYLES[shown?.variant ?? "success"];
  return (
    <div role="status" aria-live="polite" className="flex max-w-full justify-center">
      {shown && (
        <div
          className={`pointer-events-auto flex min-h-11 max-w-md items-center gap-2.5 py-1.5 pl-3.5 ${shown.action ? "pr-1.5" : "pr-4"} ${SURFACE} ${v.surface} transition-[opacity,translate,background-color,border-color] duration-200 ease-out motion-reduce:transition-none starting:translate-y-2 starting:opacity-0 ${
            mine ? "" : "translate-y-1 opacity-0"
          }`}
        >
          <span key={shown.id} className="flex min-w-0 items-center gap-2.5 transition-opacity duration-150 starting:opacity-0">
            <span aria-hidden className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-white ${v.dot}`}>
              <Icon className="h-3 w-3" strokeWidth={3} />
            </span>
            <span className={`min-w-0 truncate text-sm font-medium ${v.text}`}>{shown.message}</span>
          </span>
          {shown.action && (
            <button
              type="button"
              onClick={() => {
                shown.action?.onClick();
                dismissToast();
              }}
              className={`shrink-0 rounded-xl px-3 py-1.5 text-sm font-semibold ${v.action} active:scale-[0.97] transition-[background-color,transform] duration-150`}
            >
              {shown.action.label}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** Viewport-level fallback slot; mounted once in the root layout. */
export function GlobalToastLayer() {
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[max(1.5rem,env(safe-area-inset-bottom))] z-[70] flex justify-center px-4">
      <ToastSlot />
    </div>
  );
}
