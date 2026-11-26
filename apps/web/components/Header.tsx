"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bookmark, ChevronDown, CircleHelp, Home, Menu, Moon, Settings, Sun, UserRound } from "lucide-react";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { useColorScheme } from "@/contexts/ColorSchemeContext";
import { useFontSize } from "@/contexts/FontSizeContext";
import { Tooltip } from "@/components/ui/Tooltip";
import { ModeBadges } from "@/components/ModeBanner";
import { useModeBanners } from "@/lib/modeBanners";
import { HANDLE_IDLE_CLS } from "@/components/ui/handleStyles";

const NAV_ITEMS = [
  { href: "/", label: "Home", Icon: Home },
  { href: "/faq", label: "FAQ", Icon: CircleHelp },
  { href: "/bookmarks", label: "Bookmarks", Icon: Bookmark },
  { href: "/settings", label: "Settings", Icon: Settings },
] as const;

/** Downward drag (px) on the compact header handle that opens the navigation. */
const PULL_TO_EXPAND_PX = 16;
const HANDLE_HINT_KEY = "compactNavHint:shown";

export default function Header() {
  const [showSignInNotice, setShowSignInNotice] = useState(false);
  const { preference, setPreference } = useColorScheme();
  const { fontSize, setFontSize } = useFontSize();

  const toggleTheme = () => {
    setPreference(preference === "dark" ? "light" : "dark");
  };

  // Chat on short phone screens (`chat-compact:` in globals.css): the header
  // collapses to a chevron handle; tapping it or pulling it down drops the
  // full header in as an overlay (content underneath never moves). Closes on
  // scrim tap, Escape or navigation. An active mode (test/clinician) shows
  // as a dot on the handle; its badge lives in the expanded header.
  const pathname = usePathname();
  const isChat = pathname?.startsWith("/chat") ?? false;
  const [expanded, setExpanded] = useState(false);
  useEffect(() => setExpanded(false), [pathname]);
  const dragStartY = useRef<number | null>(null);
  const modeActive = Object.values(useModeBanners()).some((m) => m.active);
  const [hintHandle, setHintHandle] = useState(false);
  useEffect(() => {
    if (!isChat) return;
    try {
      if (sessionStorage.getItem(HANDLE_HINT_KEY)) return;
      sessionStorage.setItem(HANDLE_HINT_KEY, "1");
    } catch {}
    setHintHandle(true);
  }, [isChat]);
  useEffect(() => {
    if (!expanded) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setExpanded(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [expanded]);

  return (
    <>
    {isChat && (
      // Visually a small tab (just a chevron; same part as the side edge
      // handles, turned sideways) straddling the card's top edge, but the
      // button's hit area spans the full width and 44px of height,
      // overlapping the margins around it so it doesn't cost layout space.
      <div className="hidden chat-compact:flex typing:hidden relative z-[45] h-4 flex-none justify-center">
        <button
          type="button"
          onClick={() => setExpanded(true)}
          onPointerDown={(e) => {
            dragStartY.current = e.clientY;
          }}
          onPointerMove={(e) => {
            if (dragStartY.current !== null && e.clientY - dragStartY.current > PULL_TO_EXPAND_PX) {
              dragStartY.current = null;
              setExpanded(true);
            }
          }}
          onPointerUp={() => (dragStartY.current = null)}
          onPointerCancel={() => (dragStartY.current = null)}
          aria-expanded={expanded}
          aria-label="Show navigation"
          className="-my-3.5 flex h-11 w-full touch-none items-center justify-center"
        >
          <span className={`relative flex h-4 w-10 translate-y-2 items-center justify-center rounded-full shadow-sm shadow-slate-900/15 ${HANDLE_IDLE_CLS} ${hintHandle ? "motion-safe:animate-nav-handle-hint" : ""}`}>
            <ChevronDown aria-hidden className="h-3.5 w-3.5 shrink-0" strokeWidth={3} />
            {modeActive && <span aria-hidden className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-amber-500 ring-2 ring-white dark:ring-slate-900" />}
          </span>
        </button>
      </div>
    )}
    {isChat && expanded && (
      <div aria-hidden className="hidden chat-compact:block fixed inset-0 z-[55] bg-slate-900/20 animate-in fade-in-0 duration-200" onClick={() => setExpanded(false)} />
    )}
    <header
      data-chat-route={isChat || undefined}
      className={`typing:hidden flex-none page-container pt-4 md:pt-6 pb-4 flex items-center justify-between z-50 transition-all duration-300 ease-in-out ${
        !isChat ? "" : expanded
          ? "chat-compact:fixed chat-compact:inset-x-0 chat-compact:top-0 chat-compact:z-[56] chat-compact:rounded-b-3xl chat-compact:border-b chat-compact:border-slate-200/80 chat-compact:dark:border-white/10 chat-compact:bg-slate-50/95 chat-compact:dark:bg-slate-950/95 chat-compact:backdrop-blur chat-compact:shadow-xl chat-compact:shadow-slate-900/10 chat-compact:animate-in chat-compact:fade-in-0 chat-compact:slide-in-from-top-4 chat-compact:duration-200"
          : "chat-compact:hidden"
      }`}
    >
      {/* Left: Logo Area */}
      <div className="flex items-center gap-3">
        <Link href="/" className="flex items-center gap-3 group">
            <div className="relative w-10 h-10 flex items-center justify-center bg-gradient-to-br from-slate-200 to-white dark:from-slate-700 dark:to-slate-900 rounded-xl shadow-sm border border-slate-200 dark:border-white/10 group-hover:scale-105 transition-transform duration-300">
                <svg xmlns="http://www.w3.org/2000/svg" className="w-6 h-6 text-slate-700 dark:text-slate-100" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"></path>
                </svg>
                {/* Small AI Sparkle */}
                <div className="absolute -top-1 -right-1 w-3 h-3 bg-blue-500 dark:bg-blue-400 rounded-full blur-[2px] animate-pulse"></div>
            </div>
            {/* Title */}
            <span className="text-xl font-bold tracking-tight text-slate-700 dark:text-transparent dark:bg-clip-text dark:bg-gradient-to-br dark:from-slate-200 dark:to-slate-400 group-hover:opacity-80 transition-opacity">TrialChat</span>
        </Link>
        <ModeBadges />
      </div>

      {/* Right: Actions */}
      <div className="flex items-center gap-3 md:gap-3">
        
        {/* Navigation Links */}
        <nav className="hidden md:flex items-center gap-1">
            {NAV_ITEMS.map(({ href, label, Icon }) => (
              <Link key={href} href={href} aria-label={label} title={label} className="group flex items-center gap-2 px-2 lg:px-3 py-2 rounded-lg text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 hover:bg-slate-200/50 dark:hover:bg-white/5 transition-colors text-sm font-medium">
                <Icon className={`w-5 h-5 ${href === "/settings" ? "group-hover:rotate-90 transition-transform duration-500" : ""}`} strokeWidth={1.5} />
                <span className="hidden lg:inline">{label}</span>
              </Link>
            ))}
        </nav>
        {/* Divider */}
        <div className="mr-1 lg:mr-4 h-5 w-[1px] bg-slate-300 dark:bg-white/10 hidden md:block"></div>

        {/* Mobile navigation */}
        <DropdownMenu.Root>
             <DropdownMenu.Trigger asChild>
                <button aria-label="Menu" className="p-2 rounded-full text-slate-500 hover:bg-slate-200/50 dark:hover:bg-white/5 transition-colors block md:hidden">
                    <Menu className="w-6 h-6" strokeWidth={1.5} />
                </button>
             </DropdownMenu.Trigger>
             <DropdownMenu.Portal>
                <DropdownMenu.Content
                  sideOffset={8}
                  align="end"
                  className="z-[60] w-56 rounded-xl border border-slate-200/80 dark:border-slate-700/70 bg-white dark:bg-slate-900 py-1 shadow-lg shadow-slate-900/10 dark:shadow-black/40 origin-[var(--radix-dropdown-menu-content-transform-origin)] animate-in fade-in-0 zoom-in-95 duration-150"
                >
                  {NAV_ITEMS.map(({ href, label, Icon }) => (
                    <DropdownMenu.Item key={href} asChild>
                      <Link href={href} className="flex items-center gap-2 px-3 py-3 text-sm text-slate-700 dark:text-slate-200 outline-none data-[highlighted]:bg-slate-50 dark:data-[highlighted]:bg-slate-800">
                        <Icon className="w-4 h-4 opacity-70" strokeWidth={1.5} />
                        {label}
                      </Link>
                    </DropdownMenu.Item>
                  ))}
                  <DropdownMenu.Separator className="my-1 h-px bg-slate-200 dark:bg-slate-700/70" />
                  <DropdownMenu.Item
                    onSelect={toggleTheme}
                    className="flex items-center gap-2 px-3 py-3 text-sm text-slate-700 dark:text-slate-200 outline-none cursor-pointer data-[highlighted]:bg-slate-50 dark:data-[highlighted]:bg-slate-800"
                  >
                    <Moon className="w-4 h-4 opacity-70 dark:hidden" strokeWidth={1.5} />
                    <Sun className="w-4 h-4 opacity-70 hidden dark:block" strokeWidth={1.5} />
                    <span className="dark:hidden">Dark mode</span>
                    <span className="hidden dark:inline">Light mode</span>
                  </DropdownMenu.Item>
                  <DropdownMenu.Item
                    disabled
                    className="flex items-center gap-2 px-3 py-3 text-sm text-slate-400 dark:text-slate-500 outline-none"
                  >
                    <UserRound className="w-4 h-4 opacity-70" strokeWidth={1.5} />
                    Sign in
                    <span className="ml-auto text-[11px]">Coming soon</span>
                  </DropdownMenu.Item>
                </DropdownMenu.Content>
             </DropdownMenu.Portal>
        </DropdownMenu.Root>

        {/* Theme Toggle Button (Quick access) */}
        <div className="hidden md:block">
        <Tooltip label="Toggle dark mode">
          <button 
              onClick={toggleTheme} 
              className="w-9 h-9 rounded-full border flex items-center justify-center transition-all duration-200 hover:scale-110 active:scale-95 bg-slate-100 border-slate-300 text-slate-600 hover:bg-slate-200 hover:shadow-md hover:shadow-slate-200 dark:bg-white/5 dark:border-white/20 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:shadow-black/20" 
          >
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-4 h-4 hidden dark:block text-amber-300">
                  <path d="M12 2.25a.75.75 0 01.75.75v2.25a.75.75 0 01-1.5 0V3a.75.75 0 01.75-.75zM7.5 12a4.5 4.5 0 119 0 4.5 4.5 0 01-9 0zM18.894 6.166a.75.75 0 00-1.06-1.06l-1.591 1.59a.75.75 0 101.06 1.061l1.591-1.59zM21.75 12a.75.75 0 01-.75.75h-2.25a.75.75 0 010-1.5H21a.75.75 0 01.75.75zM17.834 18.894a.75.75 0 001.06-1.06l-1.59-1.591a.75.75 0 10-1.061 1.06l1.59 1.591zM12 18a.75.75 0 01.75.75V21a.75.75 0 01-1.5 0v-2.25A.75.75 0 0112 18zM7.758 17.303a.75.75 0 00-1.061-1.06l-1.591 1.59a.75.75 0 001.06 1.061l1.591-1.59zM6 12a.75.75 0 01-.75.75H3a.75.75 0 010-1.5h2.25A.75.75 0 016 12zM6.697 7.757a.75.75 0 001.06-1.06l-1.59-1.591a.75.75 0 00-1.061 1.06l1.59 1.591z" />
              </svg>
              <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-4 h-4 block dark:hidden text-slate-600">
                  <path fillRule="evenodd" d="M9.528 1.718a.75.75 0 01.162.819A8.97 8.97 0 009 6a9 9 0 009 9 8.97 8.97 0 003.463-.69.75.75 0 01.981.98 10.503 10.503 0 01-9.694 6.46c-5.799 0-10.5-4.7-10.5-10.5 0-4.368 2.667-8.112 6.46-9.694a.75.75 0 01.818.162z" clipRule="evenodd" />
              </svg>
          </button>
        </Tooltip>
        </div>
        
        {/* Font Size Toggle (Quick access) */}
        <Tooltip label={`Font size: ${fontSize}`}>
          <button
              onClick={() => setFontSize(fontSize === 'small' ? 'medium' : fontSize === 'medium' ? 'large' : 'small')}
              className="w-9 h-9 rounded-full border flex items-center justify-center transition-all duration-200 hover:scale-110 active:scale-95 bg-slate-100 border-slate-300 text-slate-600 hover:bg-slate-200 hover:shadow-md hover:shadow-slate-200 dark:bg-white/5 dark:border-white/20 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:shadow-black/20"
          >
              <span className="font-bold select-none leading-none text-[13px]">
                  {fontSize === 'small' ? 'A-' : fontSize === 'medium' ? 'A' : 'A+'}
              </span>
          </button>
        </Tooltip>

        {/* Avatar */}
        <div className="relative hidden md:block">
            <div className="w-9 h-9 rounded-full bg-gradient-to-tr from-blue-500 to-purple-500 p-[2px]">
                <div className="w-full h-full rounded-full bg-slate-100 dark:bg-slate-900 overflow-hidden flex items-center justify-center">
                    <button
                        onClick={() => {
                            setShowSignInNotice(true);
                            setTimeout(() => setShowSignInNotice(false), 3000);
                        }}
                        className="w-full h-full flex items-center justify-center text-[10px] font-bold text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-white transition-colors"
                    >
                        IN
                    </button>
                </div>
            </div>
            {showSignInNotice && (
                <div className="absolute right-0 top-11 z-[70] w-56 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-xl px-3.5 py-3 text-xs text-slate-600 dark:text-slate-300 animate-in fade-in-0 zoom-in-95">
                    <div className="font-semibold text-slate-800 dark:text-white mb-1">Sign-in coming soon</div>
                    Sign-in is temporarily disabled. Stay tuned!
                </div>
            )}
        </div>
      </div>
    </header>
    </>
  );
}
