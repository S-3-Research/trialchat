"use client";

import { useEffect, useRef, useState } from "react";
import { HttpUploader, type Chunk, type SessionManifest, type Uploader } from "@acadia/recorder-core";
import { useAudioLevel, useRecorder } from "@acadia/recorder-react";
import { clearUtSession, readUtSession, updateUtSession, type UtSession } from "./utSession";

/**
 * Keepalive lets the final flush survive a reload. Browsers cap all in-flight keepalive bodies
 * at ~64KB combined, so it is used only while unloading; normal uploads must not consume it.
 */
const KEEPALIVE_MAX_BYTES = 60 * 1024;
/** Plenty for speech; keeps a segment under Whisper's 25MB limit for ~100 minutes. */
const AUDIO_BITS_PER_SECOND = 32_000;

const fmt = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const mm = String(Math.floor((s % 3600) / 60)).padStart(h ? 2 : 1, "0");
  return `${h ? `${h}:` : ""}${mm}:${String(s % 60).padStart(2, "0")}`;
};

/**
 * Uploads this page load's segment, keeps cumulative chunk counts in sessionStorage, and only
 * finalizes the server recording when the participant explicitly ends the session — unmounts
 * and reloads stop the local recorder without marking the recording complete.
 */
function segmentUploader(
  session: UtSession,
  segment: number,
  ending: { current: boolean },
  unloading: { current: boolean },
): Uploader {
  const http = new HttpUploader({
    baseUrl: "/api/recordings",
    headers: () => ({ "x-upload-token": session.uploadToken, "x-segment": String(segment) }),
    keepalive: (_chunk, size) => unloading.current && size <= KEEPALIVE_MAX_BYTES,
    // gzip DOM chunks (~5-10x smaller), except during unload when there's no time to compress.
    compress: (chunk) => chunk.track === "dom" && !unloading.current,
  });
  const counted = new Set<string>();

  return {
    async putChunk(chunk: Chunk) {
      const key = `${chunk.track}:${chunk.seq}`;
      if (!counted.has(key)) {
        counted.add(key);
        updateUtSession((s) => ({ ...s, counts: { ...s.counts, [chunk.track]: (s.counts[chunk.track] ?? 0) + 1 } }));
      }
      await http.putChunk(chunk);
    },
    async finish(manifest: SessionManifest) {
      if (!ending.current) return;
      const state = readUtSession();
      await http.finish({
        ...manifest,
        tracks: manifest.tracks.map((t) => ({ ...t, chunks: state?.counts[t.kind] ?? t.chunks })),
        meta: { ...manifest.meta, segments: state?.nextSegment ?? segment + 1 },
      });
    },
  };
}

export default function UtRecorderWidget() {
  const rec = useRecorder({ meta: { source: "ut" }, audioBitsPerSecond: AUDIO_BITS_PER_SECOND });
  const level = useAudioLevel(rec.stream);
  const ending = useRef(false);
  const unloading = useRef(false);
  const started = useRef(false);
  const [session, setSession] = useState<UtSession | null>(null);
  const [micOff, setMicOff] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [done, setDone] = useState<"ok" | "error" | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  // Start (or continue) recording once per page load as a new segment.
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const s = readUtSession();
    if (!s) return;
    const segment = s.nextSegment;
    const state = updateUtSession((x) => ({ ...x, nextSegment: segment + 1 }))!;
    setSession(state);

    const begin = (audio: boolean) =>
      rec.start({
        sessionId: state.id,
        uploader: segmentUploader(state, segment, ending, unloading),
        startedAt: state.startedAt,
        audio,
      });

    void (async () => {
      try {
        await begin(state.audio);
      } catch {
        if (!state.audio) return;
        // Mic unavailable on this load (e.g. permission revoked): keep recording the screen.
        setMicOff(true);
        await begin(false).catch(() => {});
      }
      if (readUtSession()?.paused) rec.pause();
    })();
    // rec methods are stable; this must run once per mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onHide = () => {
      unloading.current = true;
      rec.flush();
    };
    // Restored from the back/forward cache: the page is alive again.
    const onShow = () => {
      unloading.current = false;
    };
    window.addEventListener("pagehide", onHide);
    window.addEventListener("pageshow", onShow);
    return () => {
      window.removeEventListener("pagehide", onHide);
      window.removeEventListener("pageshow", onShow);
    };
  }, [rec]);

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  function togglePause() {
    if (rec.state === "recording") {
      rec.pause();
      updateUtSession((s) => ({ ...s, paused: true }));
    } else if (rec.state === "paused") {
      rec.resume();
      updateUtSession((s) => ({ ...s, paused: false }));
    }
  }

  async function end() {
    setBusy(true);
    ending.current = true;
    const manifest = await rec.stop();
    setDone(manifest ? "ok" : "error");
    setBusy(false);
  }

  if (!session) return null;

  if (done) {
    return (
      <div className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
        <div className="max-w-sm rounded-xl bg-white p-6 text-slate-800 shadow-xl dark:bg-slate-900 dark:text-slate-100">
          <h2 className="text-lg font-semibold">{done === "ok" ? "Thank you!" : "Session ended"}</h2>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
            {done === "ok"
              ? "Recording has stopped and your session was saved. You can close this tab."
              : "Recording has stopped. Some data may not have been saved — please let the research team know."}
          </p>
          <button
            className="mt-4 rounded-lg bg-slate-900 px-4 py-2 text-sm text-white dark:bg-white dark:text-slate-900"
            onClick={clearUtSession}
          >
            Close
          </button>
        </div>
      </div>
    );
  }

  const live = rec.state === "recording";
  const paused = rec.state === "paused";

  return (
    <div
      data-ut-widget
      className="fixed bottom-4 left-4 z-[1000] flex items-center gap-2 rounded-full border border-slate-200 bg-white/95 py-1.5 pl-3 pr-1.5 text-sm text-slate-700 shadow-lg backdrop-blur dark:border-white/10 dark:bg-slate-900/95 dark:text-slate-200"
      role="region"
      aria-label="Session recording"
    >
      <span
        className={`size-2.5 rounded-full ${live ? "animate-pulse bg-red-500" : paused ? "bg-amber-500" : "bg-slate-400"}`}
        aria-hidden
      />
      <span className="tabular-nums">
        {live ? "Recording" : paused ? "Paused" : rec.starting ? "Starting…" : "Not recording"} · {fmt(now - session.startedAt)}
      </span>
      {live && !micOff && session.audio && (
        <span className="h-1.5 w-8 overflow-hidden rounded bg-slate-200 dark:bg-white/10" aria-label="Microphone level">
          <span className="block h-full bg-red-500" style={{ width: `${level * 100}%` }} />
        </span>
      )}
      {(micOff || !session.audio) && <span className="text-xs text-slate-500">mic off</span>}
      {(live || paused) && !confirming && (
        <>
          <button onClick={togglePause} className="rounded-full px-2.5 py-1 hover:bg-slate-100 dark:hover:bg-white/10">
            {paused ? "Resume" : "Pause"}
          </button>
          <button
            onClick={() => setConfirming(true)}
            className="rounded-full bg-slate-900 px-3 py-1 text-white dark:bg-white dark:text-slate-900"
          >
            End session
          </button>
        </>
      )}
      {!live && !paused && !rec.starting && !confirming && (
        <button
          onClick={clearUtSession}
          className="rounded-full bg-slate-900 px-3 py-1 text-white dark:bg-white dark:text-slate-900"
        >
          Leave session
        </button>
      )}
      {confirming && (
        <>
          <span className="pl-1">End and submit?</span>
          <button onClick={() => setConfirming(false)} className="rounded-full px-2.5 py-1 hover:bg-slate-100 dark:hover:bg-white/10">
            Cancel
          </button>
          <button
            disabled={busy}
            onClick={() => void end()}
            className="rounded-full bg-red-600 px-3 py-1 text-white disabled:opacity-50"
          >
            {busy ? "Saving…" : "End"}
          </button>
        </>
      )}
      {rec.error && !confirming && (
        <span className="max-w-48 truncate text-xs text-red-600" title={rec.error.message}>
          {rec.error.message}
        </span>
      )}
    </div>
  );
}
