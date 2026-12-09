"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AudioTrack,
  DomTrack,
  RecordingSession,
  type RecorderState,
  type SessionManifest,
  type Track,
  type Uploader,
} from "@acadia/recorder-core";

export type UseRecorderOptions = {
  /** Default uploader; can be overridden per recording via `start({ uploader })`. */
  uploader?: Uploader;
  /** Which signals to capture. Defaults to both. */
  dom?: boolean;
  audio?: boolean;
  /** Mic bitrate; ~32000 is plenty for speech and keeps files small (e.g. for transcription limits). */
  audioBitsPerSecond?: number;
  meta?: Record<string, unknown>;
  /** Escape hatch for custom tracks; used instead of dom/audio when provided. */
  createTracks?: (onStream: (s: MediaStream) => void) => Track[];
};

/** Per-recording overrides, e.g. a server-assigned session id and its authorized uploader. */
export type StartOptions = {
  sessionId?: string;
  uploader?: Uploader;
  meta?: Record<string, unknown>;
  /** Continue an existing timeline (epoch ms), e.g. after a page reload. */
  startedAt?: number;
  /** Override the hook-level `audio` flag for this recording, e.g. DOM-only after a mic denial. */
  audio?: boolean;
};

export type UseRecorder = {
  state: RecorderState;
  /** True while waiting for permissions / tracks to start. */
  starting: boolean;
  elapsedMs: number;
  error: Error | null;
  manifest: SessionManifest | null;
  /** Live mic stream while recording, for level meters. */
  stream: MediaStream | null;
  start(options?: StartOptions): Promise<void>;
  pause(): void;
  resume(): void;
  /** Emit buffered data now without stopping (call on `pagehide`). */
  flush(): void;
  stop(): Promise<SessionManifest | null>;
};

export function useRecorder(options: UseRecorderOptions): UseRecorder {
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const sessionRef = useRef<RecordingSession | null>(null);
  const [state, setState] = useState<RecorderState>("idle");
  const [error, setError] = useState<Error | null>(null);
  const [manifest, setManifest] = useState<SessionManifest | null>(null);
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [starting, setStarting] = useState(false);
  const startingRef = useRef(false);

  // Elapsed time excludes paused periods.
  const clock = useRef({ accumulated: 0, resumedAt: 0 });

  useEffect(() => {
    if (state !== "recording") return;
    clock.current.resumedAt = Date.now();
    const id = setInterval(
      () => setElapsedMs(clock.current.accumulated + Date.now() - clock.current.resumedAt),
      250,
    );
    return () => {
      clearInterval(id);
      clock.current.accumulated += Date.now() - clock.current.resumedAt;
    };
  }, [state]);

  // Stop capturing if the component unmounts mid-recording.
  useEffect(
    () => () => {
      const s = sessionRef.current;
      if (s && (s.status === "recording" || s.status === "paused")) void s.stop().catch(() => {});
    },
    [],
  );

  const toError = (e: unknown) => (e instanceof Error ? e : new Error(String(e)));

  const start = useCallback(async (startOptions?: StartOptions) => {
    const current = sessionRef.current?.status;
    // Ignore repeat clicks while the mic prompt is open or a session is live.
    if (startingRef.current || current === "recording" || current === "paused") return;
    startingRef.current = true;
    setStarting(true);

    const o = optionsRef.current;
    setError(null);
    setManifest(null);
    setElapsedMs(0);
    clock.current = { accumulated: 0, resumedAt: 0 };

    const withAudio = startOptions?.audio ?? o.audio !== false;
    const tracks =
      o.createTracks?.(setStream) ??
      [
        ...(o.dom === false ? [] : [new DomTrack()]),
        ...(withAudio ? [new AudioTrack({ onStream: setStream, audioBitsPerSecond: o.audioBitsPerSecond })] : []),
      ];

    try {
      const uploader = startOptions?.uploader ?? o.uploader;
      if (!uploader) throw new Error("useRecorder: no uploader provided");
      const session = new RecordingSession({
        tracks,
        uploader,
        sessionId: startOptions?.sessionId,
        startedAt: startOptions?.startedAt,
        meta: { ...o.meta, ...startOptions?.meta },
        onStateChange: setState,
        onError: (e) => setError(toError(e)),
      });
      sessionRef.current = session;
      await session.start();
    } catch (e) {
      setError(toError(e));
      setStream(null);
      throw e;
    } finally {
      startingRef.current = false;
      setStarting(false);
    }
  }, []);

  const stop = useCallback(async () => {
    const session = sessionRef.current;
    if (!session) return null;
    try {
      const m = await session.stop();
      setManifest(m);
      return m;
    } catch (e) {
      setError(toError(e));
      return null;
    } finally {
      setStream(null);
    }
  }, []);

  return {
    state,
    starting,
    elapsedMs,
    error,
    manifest,
    stream,
    start,
    pause: useCallback(() => sessionRef.current?.pause(), []),
    flush: useCallback(() => sessionRef.current?.flush(), []),
    resume: useCallback(() => sessionRef.current?.resume(), []),
    stop,
  };
}
