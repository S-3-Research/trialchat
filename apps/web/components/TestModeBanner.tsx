"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { disableTestMode, isTestMode, syncTestModeFromParam } from "@/lib/guestId";
import ModeBanner, { collapseModeBanner } from "@/components/ModeBanner";

function TestModeBannerInner() {
  const [show, setShow] = useState(false);
  const searchParams = useSearchParams();
  // useSearchParams() returns a new object on every client-side navigation
  // (e.g. clicking "New chat"), even when the `test` param itself hasn't
  // changed. Only re-sync/re-show the banner when the param's actual value
  // changes, so hiding the banner (handleExit, non-production) sticks across
  // in-app navigation instead of being clobbered by this effect re-running.
  const lastTestParamRef = useRef<string | null | undefined>(undefined);

  useEffect(() => {
    const testParam = searchParams.get("test");
    if (lastTestParamRef.current === testParam) return;
    lastTestParamRef.current = testParam;
    const active = syncTestModeFromParam(testParam);
    setShow(active);
  }, [searchParams]);

  // Cross-tab sync
  useEffect(() => {
    const onStorage = () => setShow(isTestMode());
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  // Only a real production deploy has a persistent, localStorage-backed
  // test-mode flag to actually turn off (see isTestMode()'s doc comment).
  // Everywhere else (dev, Vercel preview branches) it's always on, so
  // there's nothing to persist — the button just hides the banner for
  // the current page session; a refresh naturally brings it back.
  const isRealProduction = process.env.NEXT_PUBLIC_VERCEL_ENV === "production";

  const handleExit = useCallback(() => {
    if (!isRealProduction) {
      setShow(false);
      return;
    }
    disableTestMode();
    setShow(false);
    // Strip ?test=... from the URL if present and navigate there directly.
    // (Using router.replace() followed by window.location.reload() is racy:
    // reload() can fire before the client-side navigation has updated the
    // address bar, so the reload happens against the old URL — which still
    // has `?test=true` — and syncTestModeFromParam() re-enables test mode
    // right after we just disabled it.)
    const url = new URL(window.location.href);
    url.searchParams.delete("test");
    window.location.href = url.pathname + url.search;
  }, [isRealProduction]);

  return (
    <ModeBanner id="test" active={show}>
      <div className="bg-amber-500 dark:bg-amber-600 text-amber-950 dark:text-amber-50">
        <div className="page-container flex items-center justify-between gap-3 py-2">
          <div className="flex items-center gap-2">
            <svg className="w-4 h-4 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v3.75m9-.75a9 9 0 11-18 0 9 9 0 0118 0zm-9 3.75h.008v.008H12v-.008z" />
            </svg>
            <span className="text-sm font-semibold tracking-wide">Test Mode</span>
            <span className="hidden sm:inline text-sm text-amber-900/80 dark:text-amber-100/80">— chat sessions and link clicks are tagged as test data</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleExit}
              className="flex items-center gap-1.5 text-xs font-medium text-amber-900/80 dark:text-amber-100/80 hover:text-amber-950 dark:hover:text-white transition-colors whitespace-nowrap underline underline-offset-2 decoration-amber-700/50 dark:decoration-amber-200/50 hover:decoration-amber-950 dark:hover:decoration-white"
            >
              {isRealProduction ? "Exit test mode" : "Hide"}
            </button>
            <button
              type="button"
              onClick={() => collapseModeBanner("test")}
              aria-label="Collapse banner"
              className="p-1 -mr-1 rounded text-amber-900/80 dark:text-amber-100/80 hover:text-amber-950 dark:hover:text-white hover:bg-amber-600/30 transition-colors"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 15.75l7.5-7.5 7.5 7.5" />
              </svg>
            </button>
          </div>
        </div>
      </div>
    </ModeBanner>
  );
}

export default function TestModeBanner() {
  return (
    <Suspense fallback={null}>
      <TestModeBannerInner />
    </Suspense>
  );
}
