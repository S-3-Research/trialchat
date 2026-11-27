"use client";

import { useEffect, useState, type RefObject } from "react";

/**
 * True once `ref`'s scroll area has scrolled past `threshold` px — i.e.
 * content is now passing under whatever sits on its top edge. `resetKey`
 * re-binds when the scroll element itself is swapped out.
 */
export function useScrolledPast(ref: RefObject<HTMLElement | null>, threshold = 2, resetKey?: unknown) {
  const [past, setPast] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return setPast(false);
    const update = () => setPast(el.scrollTop > threshold);
    update();
    el.addEventListener("scroll", update, { passive: true });
    return () => el.removeEventListener("scroll", update);
  }, [ref, threshold, resetKey]);
  return past;
}
