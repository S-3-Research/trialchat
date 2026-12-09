import { describe, expect, it } from "vitest";
import { gzip } from "@acadia/recorder-core";
import { loadRecording } from "../src/loadRecording";

const json = (v: unknown) => new Blob([JSON.stringify(v)], { type: "application/json" });

describe("loadRecording", () => {
  it("orders chunks by seq, merges events by timestamp and takes audio offset from the first chunk", async () => {
    const result = await loadRecording({
      dom: [
        { seq: 1, startMs: 5000, body: json([{ timestamp: 30 }, { timestamp: 40 }]) },
        { seq: 0, startMs: 0, body: json([{ timestamp: 10 }, { timestamp: 20 }]) },
      ],
      audio: [
        { seq: 1, startMs: 6500, body: new Blob(["b"], { type: "audio/webm" }) },
        { seq: 0, startMs: 1500, body: new Blob(["a"], { type: "audio/webm" }) },
      ],
    });

    expect(result.events.map((e) => (e as { timestamp: number }).timestamp)).toEqual([10, 20, 30, 40]);
    expect(result.audio).toHaveLength(1);
    expect(result.audio[0].offsetMs).toBe(1500);
    expect(await result.audio[0].blob.text()).toBe("ab");
  });

  it("fetches url chunks and reports failures", async () => {
    const fetchImpl = (async (url: string) =>
      url === "ok" ? new Response(json([{ timestamp: 1 }])) : new Response("", { status: 403 })) as typeof fetch;

    const ok = await loadRecording({ dom: [{ seq: 0, startMs: 0, url: "ok" }], audio: [] }, { fetch: fetchImpl });
    expect(ok.events).toHaveLength(1);
    expect(ok.audio).toEqual([]);

    await expect(
      loadRecording({ dom: [{ seq: 0, startMs: 0, url: "expired" }], audio: [] }, { fetch: fetchImpl }),
    ).rejects.toThrow(/403/);
  });

  it("keeps one audio file per segment and merges DOM events across segments", async () => {
    const audio = (segment: number, seq: number, startMs: number, text: string) => ({
      segment,
      seq,
      startMs,
      body: new Blob([text], { type: "audio/webm" }),
    });
    const result = await loadRecording({
      dom: [
        { segment: 1, seq: 0, startMs: 60000, body: json([{ timestamp: 300 }]) },
        { segment: 0, seq: 0, startMs: 0, body: json([{ timestamp: 100 }]) },
      ],
      audio: [audio(1, 0, 61200, "c"), audio(0, 1, 5000, "b"), audio(0, 0, 200, "a"), audio(1, 1, 66000, "d")],
    });

    expect(result.events.map((e) => (e as { timestamp: number }).timestamp)).toEqual([100, 300]);
    expect(result.audio.map((a) => [a.segment, a.offsetMs])).toEqual([
      [0, 200],
      [1, 61200],
    ]);
    expect(await Promise.all(result.audio.map((a) => a.blob.text()))).toEqual(["ab", "cd"]);
  });

  it("gunzips compressed chunks and drops duplicate segment/seq entries", async () => {
    const compressed = await gzip(json([{ timestamp: 2 }]));
    const result = await loadRecording({
      dom: [
        { seq: 0, startMs: 0, body: json([{ timestamp: 1 }]) },
        { seq: 1, startMs: 5000, encoding: "gzip", body: compressed },
        { seq: 1, startMs: 5000, body: json([{ timestamp: 2 }]) },
      ],
      audio: [],
    });
    expect(result.events).toEqual([{ timestamp: 1 }, { timestamp: 2 }]);
  });

  it("leaves out audio segments whose first chunk is missing and reports them", async () => {
    const audio = (segment: number, seq: number, text: string) => ({
      segment,
      seq,
      startMs: segment * 60000 + seq * 5000,
      body: new Blob([text], { type: "audio/webm" }),
    });
    const result = await loadRecording({
      dom: [{ seq: 0, startMs: 0, body: json([{ timestamp: 1 }]) }],
      audio: [audio(0, 2, "c"), audio(0, 3, "d"), audio(1, 0, "x"), audio(1, 1, "y")],
    });
    expect(result.unplayableAudio).toEqual([0]);
    expect(result.audio.map((a) => a.segment)).toEqual([1]);
    expect(await result.audio[0].blob.text()).toBe("xy");
  });

  it("puts audio on the replay timeline when DOM capture started after the session clock", async () => {
    // Session clock started at t=1000 (consent click); DOM capture began 5s later on the next page.
    const dom = [{ seq: 0, startMs: 5000, body: json([{ timestamp: 6000 }, { timestamp: 7000 }]) }];
    const audio = [{ seq: 0, startMs: 5400, body: new Blob(["a"], { type: "audio/webm" }) }];

    const inferred = await loadRecording({ dom, audio });
    expect(inferred.replayStartMs).toBe(5000);
    expect(inferred.audio[0].offsetMs).toBe(400);

    const fromManifest = await loadRecording({ dom, audio }, { startedAt: 1000 });
    expect(fromManifest.replayStartMs).toBe(5000);
    expect(fromManifest.audio[0].offsetMs).toBe(400);
  });
});
