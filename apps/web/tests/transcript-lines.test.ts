import { describe, expect, it } from "vitest";
import { buildLines } from "@/lib/recordings/transcriptLines";

const w = (word: string, start: number, end = start + 0.3) => ({ word, start, end });

describe("buildLines", () => {
  it("starts lines at the first spoken word, not at the start of a mostly silent segment", () => {
    const lines = buildLines(
      [{ start: 0, end: 29.5, text: " Landing page, clicking buttons." }],
      [w("Landing", 21.2), w("page", 21.6), w("clicking", 22.1), w("buttons", 22.6)],
    );
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ start: 21.2, text: "Landing page, clicking buttons." });
    expect(lines[0].end).toBeCloseTo(22.9);
  });

  it("breaks on sentence punctuation and on pauses", () => {
    const lines = buildLines(
      [{ start: 0, end: 20, text: "Show trials. Waiting contact site" }],
      [w("Show", 1), w("trials", 1.4), w("Waiting", 2), w("contact", 8), w("site", 8.4)],
    );
    expect(lines.map((l) => [l.text, l.start])).toEqual([
      ["Show trials.", 1],
      ["Waiting", 2],
      ["contact site", 8],
    ]);
  });

  it("caps very long runs of continuous speech", () => {
    const words = Array.from({ length: 40 }, (_, i) => w(`w${i}`, i * 0.5));
    const lines = buildLines([{ start: 0, end: 20, text: words.map((x) => x.word).join(" ") }], words, { maxLineS: 5 });
    expect(lines.length).toBeGreaterThan(3);
    for (const l of lines) expect(l.end - l.start).toBeLessThanOrEqual(5);
  });

  it("falls back to the word list when segment tokens don't line up, and joins CJK without spaces", () => {
    expect(buildLines([{ start: 0, end: 3, text: "don't-know" }], [w("don't", 0.5), w("know", 0.9)])[0].text).toBe("don't know");
    expect(buildLines([{ start: 0, end: 3, text: "你好世界" }], [w("你好", 0.5), w("世界", 0.9)])[0].text).toBe("你好世界");
  });

  it("drops likely hallucinated segments and their words, and keeps segments without word data", () => {
    const lines = buildLines(
      [
        { start: 0, end: 10, text: "Thanks for watching!", no_speech_prob: 0.9, avg_logprob: -1.5 },
        { start: 10, end: 14, text: "Real speech" },
      ],
      [w("Thanks", 2), w("for", 2.3), w("watching", 2.6)],
    );
    expect(lines).toEqual([{ start: 10, end: 14, text: "Real speech" }]);
  });
});
