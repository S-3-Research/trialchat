"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { Bookmark, CircleHelp, Home, Moon, Settings, ShieldCheck, Sun, Type, UserRound } from "lucide-react";
import { useColorScheme } from "@/contexts/ColorSchemeContext";
import { useFontSize } from "@/contexts/FontSizeContext";
import { ModeBadges } from "@/components/ModeBanner";
import { useModeBanners } from "@/lib/modeBanners";

export const NAV_ITEMS = [
  { href: "/", label: "Home", Icon: Home },
  { href: "/faq", label: "FAQ", Icon: CircleHelp },
  { href: "/bookmarks", label: "Saved Trials", Icon: Bookmark },
  { href: "/settings", label: "Settings", Icon: Settings },
] as const;

/** The TrialChat speech-bubble mark (Header.tsx draws the large version). */
export const LOGO_PATH =
  "M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z";

const ITEM_CLASS =
  "flex items-center gap-2 px-3 py-3 text-sm text-slate-700 dark:text-slate-200 outline-none cursor-pointer data-[highlighted]:bg-slate-50 dark:data-[highlighted]:bg-slate-800";
const FONT_SIZES = [
  { value: "small", label: "A-" },
  { value: "medium", label: "A" },
  { value: "large", label: "A+" },
] as const;

/**
 * The app menu's contents — one list for every entry point (the logo menu
 * in the compact Chat header, the hamburger in the full mobile header):
 * active modes, navigation, theme, text size and sign-in.
 */
export function AppMenuContent({ align }: { align: "start" | "end" }) {
  const { preference, setPreference } = useColorScheme();
  const { fontSize, setFontSize } = useFontSize();
  const modeActive = Object.values(useModeBanners()).some((m) => m.active);
  return (
    <DropdownMenu.Portal>
      <DropdownMenu.Content
        sideOffset={8}
        align={align}
        collisionPadding={12}
        className="z-[60] w-60 rounded-xl border border-slate-200/80 dark:border-slate-700/70 bg-white dark:bg-slate-900 py-1 shadow-lg shadow-slate-900/10 dark:shadow-black/40 origin-[var(--radix-dropdown-menu-content-transform-origin)] animate-in fade-in-0 zoom-in-95 duration-150"
      >
        {modeActive && (
          <>
            {/* Tapping a badge expands that mode's banner, as in the full header. */}
            <div className="px-3 pt-2 pb-2">
              <ModeBadges />
            </div>
            <DropdownMenu.Separator className="my-1 h-px bg-slate-200 dark:bg-slate-700/70" />
          </>
        )}
        {NAV_ITEMS.map(({ href, label, Icon }) => (
          <DropdownMenu.Item key={href} asChild>
            <Link href={href} className={ITEM_CLASS}>
              <Icon className="w-4 h-4 opacity-70" strokeWidth={1.5} />
              {label}
            </Link>
          </DropdownMenu.Item>
        ))}
        <DropdownMenu.Item asChild>
          <Link href="/privacy" className={ITEM_CLASS}>
            <ShieldCheck className="w-4 h-4 opacity-70" strokeWidth={1.5} />
            Privacy
          </Link>
        </DropdownMenu.Item>
        <DropdownMenu.Separator className="my-1 h-px bg-slate-200 dark:bg-slate-700/70" />
        <DropdownMenu.Item onSelect={() => setPreference(preference === "dark" ? "light" : "dark")} className={ITEM_CLASS}>
          <Moon className="w-4 h-4 opacity-70 dark:hidden" strokeWidth={1.5} />
          <Sun className="w-4 h-4 opacity-70 hidden dark:block" strokeWidth={1.5} />
          <span className="dark:hidden">Dark mode</span>
          <span className="hidden dark:inline">Light mode</span>
        </DropdownMenu.Item>
        <div className="flex items-center gap-2 pl-3 pr-2 py-1.5 text-sm text-slate-700 dark:text-slate-200">
          <Type aria-hidden className="w-4 h-4 opacity-70" strokeWidth={1.5} />
          <span id="app-menu-text-size">Text size</span>
          {/* Stays open on pick so the change can be judged in place. */}
          <DropdownMenu.RadioGroup
            value={fontSize}
            onValueChange={(v) => setFontSize(v as (typeof FONT_SIZES)[number]["value"])}
            aria-labelledby="app-menu-text-size"
            className="ml-auto flex rounded-lg bg-slate-100 dark:bg-slate-800 p-0.5"
          >
            {FONT_SIZES.map(({ value, label }) => (
              <DropdownMenu.RadioItem
                key={value}
                value={value}
                onSelect={(e) => e.preventDefault()}
                className="min-w-9 rounded-md px-2 py-1.5 text-center text-[13px] font-bold text-slate-500 dark:text-slate-400 outline-none cursor-pointer data-[state=checked]:bg-white data-[state=checked]:text-slate-900 data-[state=checked]:shadow-sm dark:data-[state=checked]:bg-slate-700 dark:data-[state=checked]:text-white data-[highlighted]:ring-2 data-[highlighted]:ring-blue-500/40"
              >
                {label}
              </DropdownMenu.RadioItem>
            ))}
          </DropdownMenu.RadioGroup>
        </div>
        <DropdownMenu.Item disabled className="flex items-center gap-2 px-3 py-3 text-sm text-slate-400 dark:text-slate-500 outline-none">
          <UserRound className="w-4 h-4 opacity-70" strokeWidth={1.5} />
          Sign in
          <span className="ml-auto text-[11px]">Coming soon</span>
        </DropdownMenu.Item>
      </DropdownMenu.Content>
    </DropdownMenu.Portal>
  );
}

const HINT_KEY = "appMenuHint:shown";
let hintClaimed = false;

/**
 * Compact Chat header only (`chat-compact:`, where the full header is
 * hidden): the logo at the start of the Trials and Chat titles opens the app
 * menu in one step (active modes are listed at its top). It looks like a
 * button (tile, border, shadow), presses in, and swells once per session.
 */
export function CompactAppMenu() {
  const [hint, setHint] = useState(false);
  useEffect(() => {
    if (hintClaimed) return;
    try {
      if (sessionStorage.getItem(HINT_KEY)) return;
      sessionStorage.setItem(HINT_KEY, "1");
    } catch {}
    hintClaimed = true;
    setHint(true);
  }, []);
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          aria-label="Menu"
          // -m-2/p-2: a 44px hit area around the 28px tile without shifting the title.
          className="hidden chat-compact:inline-flex shrink-0 -m-2 p-2 rounded-xl touch-manipulation select-none [-webkit-touch-callout:none] transition-transform duration-100 ease-out active:scale-95"
        >
          <span className={`relative flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 dark:border-white/10 bg-gradient-to-br from-slate-200 to-white dark:from-slate-700 dark:to-slate-900 shadow-sm ${hint ? "motion-safe:animate-app-menu-hint" : ""}`}>
            <svg aria-hidden className="h-4 w-4 text-slate-700 dark:text-slate-100" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d={LOGO_PATH} />
            </svg>
            {/* The full logo's breathing AI sparkle, scaled down. */}
            <span aria-hidden className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-blue-500 dark:bg-blue-400 blur-[1.5px] motion-safe:animate-pulse" />
          </span>
        </button>
      </DropdownMenu.Trigger>
      <AppMenuContent align="start" />
    </DropdownMenu.Root>
  );
}
