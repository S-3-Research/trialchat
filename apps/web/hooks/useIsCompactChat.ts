"use client";

import { useEffect, useState } from "react";

/** Mirrors the `chat-compact` CSS variant in globals.css: a phone, portrait or landscape. */
export const COMPACT_CHAT_QUERY = "(pointer: coarse) and (width < 48rem), (pointer: coarse) and (height < 32rem)";

const matches = () => typeof window !== "undefined" && window.matchMedia(COMPACT_CHAT_QUERY).matches;

/** True on phones, where the Chat page goes edge to edge (see `chat-compact`). */
export function useIsCompactChat(): boolean {
  const [compact, setCompact] = useState(matches);
  useEffect(() => {
    const mq = window.matchMedia(COMPACT_CHAT_QUERY);
    setCompact(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setCompact(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return compact;
}
