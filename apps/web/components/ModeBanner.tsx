"use client";

import { useEffect } from "react";
import { getModeBanner, setModeBanner, toggleModeBanner, useModeBanners, type ModeBannerId } from "@/lib/modeBanners";

const AUTO_COLLAPSE_MS = 3000;
const seenKey = (id: ModeBannerId) => `modeBanner:${id}:collapsed`;

function markSeen(id: ModeBannerId) {
  try {
    sessionStorage.setItem(seenKey(id), "1");
  } catch {}
}

/**
 * Collapsible wrapper for site-wide mode banners. Shows expanded for a few
 * seconds the first time a mode is active in this tab, then collapses into
 * the badge rendered by <ModeBadges /> in the Header.
 */
export default function ModeBanner({
  id,
  active,
  children,
}: {
  id: ModeBannerId;
  active: boolean;
  children: React.ReactNode;
}) {
  const { expanded } = useModeBanners()[id];

  useEffect(() => {
    if (!active) {
      setModeBanner(id, { active: false, expanded: false, pinned: false });
      return;
    }
    let seen = false;
    try {
      seen = sessionStorage.getItem(seenKey(id)) === "1";
    } catch {}
    if (seen) {
      setModeBanner(id, { active: true, expanded: false });
      return;
    }
    setModeBanner(id, { active: true, expanded: true, pinned: false });
    const timer = setTimeout(() => {
      markSeen(id);
      if (!getModeBanner(id).pinned) setModeBanner(id, { expanded: false });
    }, AUTO_COLLAPSE_MS);
    return () => clearTimeout(timer);
  }, [id, active]);

  useEffect(() => () => setModeBanner(id, { active: false, expanded: false }), [id]);

  if (!active) return null;

  return (
    <div
      className={`grid flex-none w-full z-40 transition-[grid-template-rows] duration-300 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none ${
        expanded ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
      }`}
      aria-hidden={!expanded}
      inert={!expanded}
    >
      <div className="min-h-0 overflow-hidden">{children}</div>
    </div>
  );
}

export function collapseModeBanner(id: ModeBannerId) {
  markSeen(id);
  toggleModeBanner(id, false);
}

const BADGES: Record<ModeBannerId, { label: string; title: string; className: string }> = {
  test: {
    label: "Test",
    title: "Test mode — click for details",
    className: "bg-amber-500 dark:bg-amber-600 text-amber-950 dark:text-amber-50 hover:bg-amber-400 dark:hover:bg-amber-500",
  },
  clinician: {
    label: "Clinician",
    title: "Clinician mode — click for details",
    className: "bg-emerald-600 dark:bg-emerald-700 text-white hover:bg-emerald-500 dark:hover:bg-emerald-600",
  },
};

/** Persistent mode indicators shown in the Header; click to expand/collapse the matching banner. */
export function ModeBadges() {
  const modes = useModeBanners();
  const ids = (Object.keys(BADGES) as ModeBannerId[]).filter((id) => modes[id].active);
  if (ids.length === 0) return null;

  return (
    <div className="flex items-center gap-1.5">
      {ids.map((id) => (
        <button
          key={id}
          type="button"
          onClick={() => {
            if (modes[id].expanded) markSeen(id);
            toggleModeBanner(id);
          }}
          aria-expanded={modes[id].expanded}
          title={BADGES[id].title}
          className={`rounded-full px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide transition-[background-color,transform] duration-150 active:scale-95 ${BADGES[id].className}`}
        >
          {BADGES[id].label}
        </button>
      ))}
    </div>
  );
}
