"use client";
import type { ReactNode } from "react";
import { Bookmark } from "lucide-react";
import { useBookmarks } from "@/hooks/useBookmarks";
import { toTrialSnapshot } from "@/lib/bookmarks";
import type { Trial } from "@/lib/types/trialSearch";
import { Tooltip } from "@/components/ui/Tooltip";
import { useNotify } from "@/components/ui/Toast";

/**
 * The labelled Save toggle on trial cards: a borderless pill, grey "Save"
 * until saved, then blue "Saved" with a filled icon. (The details footer
 * keeps the same grey→blue logic in its outlined action pills.)
 */
export const saveToggleClass = (saved: boolean) =>
  `inline-flex items-center rounded-full font-semibold ${
    saved
      ? "text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-500/10"
      : "text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
  }`;

/** `compact` renders a bare inline icon button (no padding/background), meant to be
 * embedded inside another pill/badge (e.g. the card's #NN index pill) rather than
 * standing alone. `pillClassName` instead makes the *whole* pill the button — hover/
 * press feedback and the click hit area cover the entire pill, not just the icon,
 * with `children` (e.g. the "#NN" label) rendered alongside it. `trial` is captured
 * into the bookmark as-is — it's the only copy of this trial's data any frozen
 * conversation built from it will ever see. */
export function BookmarkButton({ trial, sourceThreadId, sourceSearchId, compact, pillClassName, iconClassName = "h-3 w-3", showLabel, labelClassName, onToggle, children }: { trial: Trial; sourceThreadId?: string; sourceSearchId?: string; compact?: boolean; /** A function gets whether the trial is saved (see `saveToggleClass`). */ pillClassName?: string | ((saved: boolean) => string); /** Icon size for the `pillClassName` variant. */ iconClassName?: string; /** `pillClassName` variant: icon followed by "Save" / "Saved". */ showLabel?: boolean; /** Classes for that label, e.g. to hide it where the row is tight. */ labelClassName?: string; /** Replaces the built-in add/remove + confirmation toast (e.g. /bookmarks' animated remove with undo). */ onToggle?: (next: boolean) => void; children?: ReactNode }) {
  const { ready, error, isTrialBookmarked, setBookmarked } = useBookmarks();
  const trialId = trial.id!;
  const active = isTrialBookmarked(trialId);
  const notify = useNotify();
  const onClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    const next = !active;
    if (onToggle) return onToggle(next);
    const ok = setBookmarked(trialId, next, toTrialSnapshot(trial), { sourceThreadId, sourceSearchId });
    if (!ok) return notify(next ? "Couldn't save trial" : "Couldn't remove trial", { variant: "info" });
    notify(next ? "Trial saved" : "Removed from Saved Trials", { variant: next ? "success" : "info" });
  };

  if (pillClassName) {
    const pillClass = typeof pillClassName === "function" ? pillClassName(active) : pillClassName;
    const pill = <button type="button" disabled={!ready} aria-pressed={active}
      aria-label={showLabel ? `${active ? "Saved" : "Save"} ${trialId}${active ? " (remove from Saved Trials)" : " to Saved Trials"}` : `${active ? "Remove saved trial" : "Save trial"} ${trialId}`}
      className={`${pillClass} group active:scale-95 transition-[color,background-color,transform] duration-150 disabled:opacity-40 disabled:active:scale-100 ${showLabel ? "" : "hover:brightness-95 dark:hover:brightness-125"}`}
      onClick={onClick}>
      {children}
      <Bookmark className={`${iconClassName} transition-transform duration-150 group-hover:scale-110`} fill={active ? "currentColor" : "none"} />
      {showLabel && <span className={labelClassName}>{active ? "Saved" : "Save"}</span>}
    </button>;
    return showLabel ? pill : <Tooltip label={active ? "Remove from Saved Trials" : "Save trial"}>{pill}</Tooltip>;
  }

  const button = <Tooltip label={active ? "Remove from Saved Trials" : "Save trial"}>
      <button type="button" disabled={!ready} aria-pressed={active} aria-label={`${active ? "Remove saved trial" : "Save trial"} ${trialId}`}
        className={compact
          ? `rounded-full p-0.5 transition-all duration-150 hover:scale-110 active:scale-90 disabled:opacity-40 disabled:hover:scale-100 ${
              active
                ? "text-blue-600 dark:text-blue-400 hover:bg-blue-100/70 dark:hover:bg-blue-900/40"
                : "text-current hover:bg-black/5 dark:hover:bg-white/10"
            }`
          : "rounded-lg p-2 text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-950 disabled:opacity-40 transition-all duration-150 hover:scale-105 active:scale-90"}
        onClick={onClick}>
        <Bookmark className={compact ? "h-3 w-3" : "h-4 w-4"} fill={active ? "currentColor" : "none"} />
      </button>
    </Tooltip>;
  if (compact) return button;
  return <span className="inline-flex flex-col items-end">
    {button}
    {error && <span role="alert" className="text-xs text-red-600">{error}</span>}
  </span>;
}

