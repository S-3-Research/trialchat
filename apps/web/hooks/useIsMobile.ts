import { useEffect, useState } from "react";

// Below 1024px the 36%-wide chat column of the dual layout gets too narrow
// (<~340px) and its content is clipped, so use the single-panel layout.
// .98 (not .0) so fractional viewport widths (browser zoom) can't fall in a
// gap between this and Tailwind's `lg:` (min-width: 1024px).
const MOBILE_BREAKPOINT = 1023.98;

const getIsMobile = () =>
  typeof window !== "undefined"
    ? window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT}px)`).matches
    : false;

/**
 * Returns true when the viewport width is < 1024px (single-panel layout).
 * Reads matchMedia synchronously on first render to avoid a flash on mobile.
 * Updates reactively on viewport resize.
 */
export const useIsMobile = (): boolean => {
  const [isMobile, setIsMobile] = useState(getIsMobile);

  useEffect(() => {
    const mq = window.matchMedia(`(max-width: ${MOBILE_BREAKPOINT}px)`);
    // Sync in case width changed between SSR and hydration
    setIsMobile(mq.matches);

    const handler = (e: MediaQueryListEvent) => setIsMobile(e.matches);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, []);

  return isMobile;
};
