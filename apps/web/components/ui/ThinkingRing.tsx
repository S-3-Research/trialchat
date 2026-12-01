/**
 * The one "TrialChat is working on this" signal outside the conversation: a
 * slow blue breathing outline on whatever the run concerns — the ask box it
 * was sent from, the trial card it's about. (Inside the conversation the
 * three dots mark where the reply will appear, in the same blue.) Place it
 * in a `relative` box; it follows that box's corner radius. Opacity-only, so
 * it stays smooth while a reply streams; a still outline under reduced
 * motion.
 */
export function ThinkingRing({ active }: { active: boolean }) {
  return (
    <span aria-hidden className={`thinking-ring-fade ${active ? "opacity-100" : "opacity-0"}`}>
      <span className={`thinking-ring ${active ? "thinking-ring-on" : ""}`} />
    </span>
  );
}
