import type {
  Chunk,
  RecorderState,
  SessionManifest,
  Track,
  TrackContext,
  TrackKind,
  Uploader,
} from "./types";

export type RecordingSessionOptions = {
  tracks: Track[];
  uploader: Uploader;
  sessionId?: string;
  meta?: Record<string, unknown>;
  onError?: (error: unknown) => void;
  onStateChange?: (state: RecorderState) => void;
  /**
   * Failed chunk uploads are retried this many times (backoff 0.5s, 1s, 2s, 4s, then 8s) before
   * being reported. The default rides out ~24s of network trouble: a lost chunk can make a
   * whole audio segment unplayable (the first one carries the container header).
   */
  uploadRetries?: number;
  /**
   * Epoch ms to measure chunk offsets from. Pass the original start when continuing a
   * recording after a page reload so all segments share one timeline. Defaults to now.
   */
  startedAt?: number;
};

const newId = () =>
  globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`;

/**
 * Coordinates tracks on one clock and routes their chunks to an Uploader.
 * Pause/resume apply to every track.
 */
export class RecordingSession {
  readonly sessionId: string;
  private state: RecorderState = "idle";
  private startedAt = 0;
  private stoppedAt = 0;
  private readonly seq = new Map<TrackKind, number>();
  private pending = new Set<Promise<void>>();
  private failed = false;

  constructor(private readonly options: RecordingSessionOptions) {
    this.sessionId = options.sessionId ?? newId();
  }

  get status(): RecorderState {
    return this.state;
  }

  /** Wall-clock milliseconds since start. */
  now(): number {
    return Date.now() - this.startedAt;
  }

  async start(): Promise<void> {
    if (this.state !== "idle") throw new Error(`Cannot start from state "${this.state}"`);
    this.startedAt = this.options.startedAt ?? Date.now();
    const started: Track[] = [];
    try {
      for (const track of this.options.tracks) {
        await track.start(this.contextFor(track));
        started.push(track);
      }
    } catch (error) {
      // Roll back so a denied mic permission doesn't leave DOM recording running.
      await Promise.allSettled(started.map((t) => t.stop()));
      throw error;
    }
    this.setState("recording");
  }

  pause() {
    if (this.state !== "recording") return;
    this.options.tracks.forEach((t) => t.pause?.());
    this.setState("paused");
  }

  resume() {
    if (this.state !== "paused") return;
    this.options.tracks.forEach((t) => t.resume?.());
    this.setState("recording");
  }

  /** Emit buffered data now (e.g. on `pagehide`) without stopping. */
  flush() {
    if (this.state !== "recording" && this.state !== "paused") return;
    this.options.tracks.forEach((t) => t.flush?.());
  }

  async stop(): Promise<SessionManifest> {
    if (this.state !== "recording" && this.state !== "paused") {
      throw new Error(`Cannot stop from state "${this.state}"`);
    }
    this.stoppedAt = Date.now();
    await Promise.allSettled(this.options.tracks.map((t) => t.stop()));
    await Promise.allSettled([...this.pending]);

    const manifest: SessionManifest = {
      sessionId: this.sessionId,
      startedAt: this.startedAt,
      durationMs: this.stoppedAt - this.startedAt,
      meta: this.options.meta ?? {},
      tracks: this.options.tracks.map((t) => ({
        kind: t.kind,
        mime: t.mime,
        chunks: this.seq.get(t.kind) ?? 0,
        offsetMs: t.offsetMs,
      })),
    };
    this.setState("stopped");
    await this.options.uploader.finish(manifest);
    return manifest;
  }

  private contextFor(track: Track): TrackContext {
    return {
      now: () => this.now(),
      onError: (e) => this.options.onError?.(e),
      emit: ({ startMs, mime, body }) => {
        const seq = this.seq.get(track.kind) ?? 0;
        this.seq.set(track.kind, seq + 1);
        const chunk: Chunk = {
          sessionId: this.sessionId,
          track: track.kind,
          seq,
          startMs,
          mime,
          body,
        };
        const task: Promise<void> = this.upload(chunk).finally(() => this.pending.delete(task));
        this.pending.add(task);
      },
    };
  }

  private async upload(chunk: Chunk) {
    const retries = this.options.uploadRetries ?? 6;
    for (let attempt = 0; ; attempt++) {
      try {
        await this.options.uploader.putChunk(chunk);
        return;
      } catch (error) {
        if (attempt >= retries) {
          if (!this.failed) {
            this.failed = true;
            this.options.onError?.(error);
          }
          return;
        }
        await new Promise((r) => setTimeout(r, Math.min(500 * 2 ** attempt, 8000)));
      }
    }
  }

  private setState(state: RecorderState) {
    this.state = state;
    this.options.onStateChange?.(state);
  }
}
