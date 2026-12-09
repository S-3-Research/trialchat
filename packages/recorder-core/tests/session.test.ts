import { describe, expect, it, vi } from "vitest";
import { MemoryUploader, RecordingSession } from "../src";
import type { Track, TrackContext } from "../src";

class FakeTrack implements Track {
  mime = "text/plain";
  offsetMs = 0;
  ctx?: TrackContext;
  stopped = false;
  constructor(
    readonly kind: "dom" | "audio",
    private readonly failStart = false,
  ) {}
  async start(ctx: TrackContext) {
    if (this.failStart) throw new Error("denied");
    this.ctx = ctx;
  }
  async stop() {
    this.stopped = true;
    this.ctx?.emit({ startMs: 5, mime: this.mime, body: new Blob(["last"]) });
  }
}

describe("RecordingSession", () => {
  it("routes chunks per track with increasing seq and writes a manifest", async () => {
    const uploader = new MemoryUploader();
    const dom = new FakeTrack("dom");
    const audio = new FakeTrack("audio");
    const session = new RecordingSession({ tracks: [dom, audio], uploader, meta: { task: "t1" } });

    await session.start();
    dom.ctx!.emit({ startMs: 0, mime: "text/plain", body: new Blob(["a"]) });
    const manifest = await session.stop();

    expect(uploader.chunks.filter((c) => c.track === "dom").map((c) => c.seq)).toEqual([0, 1]);
    expect(uploader.chunks.filter((c) => c.track === "audio")).toHaveLength(1);
    expect(manifest.tracks.find((t) => t.kind === "dom")?.chunks).toBe(2);
    expect(manifest.meta).toEqual({ task: "t1" });
    expect(uploader.manifest).toBe(manifest);
    expect(session.status).toBe("stopped");
  });

  it("stops already-started tracks when a later track fails to start", async () => {
    const dom = new FakeTrack("dom");
    const session = new RecordingSession({
      tracks: [dom, new FakeTrack("audio", true)],
      uploader: new MemoryUploader(),
    });
    await expect(session.start()).rejects.toThrow("denied");
    expect(dom.stopped).toBe(true);
    expect(session.status).toBe("idle");
  });

  it("retries failed uploads and reports persistent failure once", async () => {
    vi.useFakeTimers();
    const onError = vi.fn();
    const uploader = new MemoryUploader();
    let calls = 0;
    uploader.putChunk = async () => {
      calls++;
      throw new Error("net");
    };
    const dom = new FakeTrack("dom");
    const session = new RecordingSession({ tracks: [dom], uploader, uploadRetries: 2, onError });
    await session.start();
    const stopping = session.stop();
    await vi.runAllTimersAsync();
    await stopping;
    expect(calls).toBe(3);
    expect(onError).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });

  it("rejects invalid state transitions", async () => {
    const session = new RecordingSession({ tracks: [], uploader: new MemoryUploader() });
    await expect(session.stop()).rejects.toThrow();
    await session.start();
    await expect(session.start()).rejects.toThrow();
  });
});

describe("RecordingSession continuation", () => {
  it("measures chunk offsets from a provided startedAt so reload segments share a timeline", async () => {
    const uploader = new MemoryUploader();
    const dom = new FakeTrack("dom");
    const startedAt = Date.now() - 60_000;
    const session = new RecordingSession({ tracks: [dom], uploader, startedAt });
    await session.start();
    expect(session.now()).toBeGreaterThanOrEqual(60_000);
    const manifest = await session.stop();
    expect(manifest.startedAt).toBe(startedAt);
    expect(manifest.durationMs).toBeGreaterThanOrEqual(60_000);
  });

  it("flush() asks every track to emit and is a no-op when not recording", async () => {
    const flushed: string[] = [];
    const make = (kind: "dom" | "audio") =>
      Object.assign(new FakeTrack(kind), { flush: () => flushed.push(kind) });
    const session = new RecordingSession({ tracks: [make("dom"), make("audio")], uploader: new MemoryUploader() });
    session.flush();
    expect(flushed).toEqual([]);
    await session.start();
    session.flush();
    expect(flushed).toEqual(["dom", "audio"]);
  });
});

describe("RecordingSession upload resilience", () => {
  it("by default keeps retrying through ~20s of failures instead of dropping the chunk", async () => {
    vi.useFakeTimers();
    const uploader = new MemoryUploader();
    let failures = 5;
    const put = uploader.putChunk.bind(uploader);
    uploader.putChunk = async (c) => {
      if (failures-- > 0) throw new TypeError("Failed to fetch");
      await put(c);
    };
    const onError = vi.fn();
    const dom = new FakeTrack("dom");
    const session = new RecordingSession({ tracks: [dom], uploader, onError });
    await session.start();
    const stopping = session.stop();
    await vi.runAllTimersAsync();
    await stopping;
    expect(uploader.chunks).toHaveLength(1);
    expect(onError).not.toHaveBeenCalled();
    vi.useRealTimers();
  });
});
