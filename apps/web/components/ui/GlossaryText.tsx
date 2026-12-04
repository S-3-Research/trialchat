"use client";

import type { ReactNode } from "react";
import { findGlossaryTerms, type GlossaryMatch } from "@/lib/glossary";
import { GlossaryTerm } from "./GlossaryTerm";

/**
 * Plain text with dictionary terms (lib/glossary.ts) explained on hover/tap.
 * For a block of several texts, pass `matches` from `findFirstGlossaryTerms`
 * so each term is marked only where it first appears — underlining every
 * repeat is noise.
 */
export function GlossaryText({ text, matches }: { text: string; matches?: GlossaryMatch[] }) {
  const found = matches ?? findGlossaryTerms(text);
  if (!found.length) return <>{text}</>;
  const parts: ReactNode[] = [];
  let last = 0;
  for (const { start, end, entry } of found) {
    if (start > last) parts.push(text.slice(last, start));
    const match = text.slice(start, end);
    parts.push(
      <GlossaryTerm key={start} entry={entry} askText={match}>
        {match}
      </GlossaryTerm>,
    );
    last = end;
  }
  if (last < text.length) parts.push(text.slice(last));
  return <>{parts}</>;
}
