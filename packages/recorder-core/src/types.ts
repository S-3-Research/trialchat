export type TrackKind = "dom" | "audio";

/** One uploadable piece of a track. `startMs` is relative to the session start. */
export interface Chunk {
  sessionId: string;
  track: TrackKind;
  seq: number;
  startMs: number;
  mime: string;
  body: Blob;
}

/** Where chunks go. Implement this to target Supabase, S3, your own API, etc. */
export interface Uploader {
  putChunk(chunk: Chunk): Promise<void>;
  finish(manifest: SessionManifest): Promise<void>;
}

export interface TrackManifest {
  kind: TrackKind;
  mime: string;
  chunks: number;
  /** Offset of the track's first sample from session start, for aligning playback. */
  offsetMs: number;
}

export interface SessionManifest {
  sessionId: string;
  /** Epoch ms of session start. */
  startedAt: number;
  durationMs: number;
  tracks: TrackManifest[];
  meta: Record<string, unknown>;
}

/** A track captures one kind of data and hands finished chunks to the session. */
export interface Track {
  readonly kind: TrackKind;
  start(ctx: TrackContext): Promise<void>;
  /** Flush pending data and release resources. */
  stop(): Promise<void>;
  pause?(): void;
  resume?(): void;
  /** Emit any buffered data immediately. */
  flush?(): void;
  readonly mime: string;
  readonly offsetMs: number;
}

export interface TrackContext {
  now(): number;
  emit(chunk: { startMs: number; mime: string; body: Blob }): void;
  onError(error: unknown): void;
}

export type RecorderState = "idle" | "recording" | "paused" | "stopped";
