/**
 * Turns Whisper output into transcript lines that start when the person actually starts
 * speaking. Whisper's own segments can span ~30s of mostly silence, so lines are rebuilt from
 * word timestamps: a new line starts after a sentence-ending word, after a pause, or when a
 * line gets too long. Segment text is only used to recover punctuation.
 */

export type WhisperWord = { word: string; start: number; end: number };
export type WhisperSegment = {
  start: number;
  end: number;
  text: string;
  no_speech_prob?: number;
  avg_logprob?: number;
};
export type LineSeconds = { start: number; end: number; text: string };

export type LineOptions = {
  /** Silence (seconds) between words that starts a new line. */
  maxGapS?: number;
  /** Longest a line may run (seconds) before breaking at the next word. */
  maxLineS?: number;
};

/** Whisper tends to invent text over silence; drop segments it is confident are not speech. */
export const isLikelySpeech = (s: WhisperSegment) =>
  !((s.no_speech_prob ?? 0) > 0.6 && (s.avg_logprob ?? 0) < -1) && s.text.trim().length > 0;

const CJK = /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af\uff00-\uffef]/;
const SENTENCE_END = /[.?!…。？！]["'”’)\]]*$/;

function joinWords(words: string[]): string {
  return words
    .reduce((text, w) => (text && !CJK.test(w) && !CJK.test(text.slice(-1)) ? `${text} ${w}` : text + w), "")
    .trim();
}

export function buildLines(
  segments: WhisperSegment[],
  words: WhisperWord[],
  { maxGapS = 1, maxLineS = 12 }: LineOptions = {},
): LineSeconds[] {
  const lines: LineSeconds[] = [];
  const sorted = [...words].sort((a, b) => a.start - b.start);
  let w = 0;

  for (const seg of [...segments].sort((a, b) => a.start - b.start)) {
    // Words belong to the segment they start in; each word is used at most once.
    const segWords: WhisperWord[] = [];
    while (w < sorted.length && sorted[w].start < seg.end) {
      if (sorted[w].start >= seg.start - 0.05) segWords.push(sorted[w]);
      w++;
    }
    if (!isLikelySpeech(seg)) continue;

    if (segWords.length === 0) {
      lines.push({ start: seg.start, end: seg.end, text: seg.text.trim() });
      continue;
    }

    // Whisper's word list has no punctuation; borrow it from the segment text when tokens line up.
    const tokens = seg.text.trim().split(/\s+/);
    const display = tokens.length === segWords.length ? tokens : segWords.map((x) => x.word.trim());

    let current: { start: number; end: number; parts: string[] } | null = null;
    const flush = () => {
      if (current && current.parts.length) {
        lines.push({ start: current.start, end: current.end, text: joinWords(current.parts) });
      }
      current = null;
    };

    segWords.forEach((word, i) => {
      if (current && (word.start - current.end > maxGapS || word.end - current.start > maxLineS)) flush();
      current ??= { start: word.start, end: word.end, parts: [] };
      current.parts.push(display[i]);
      current.end = Math.max(current.end, word.end);
      if (SENTENCE_END.test(display[i])) flush();
    });
    flush();
  }

  return lines.filter((l) => l.text.length > 0);
}
