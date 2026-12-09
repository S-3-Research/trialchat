"use client";

import { use, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { PageShell } from "@/components/page/Page";
import { useRouter } from "next/navigation";
import {
  SessionPlayer,
  loadRecording,
  type ChunkSource,
  type LoadedRecording,
  type SessionPlayerHandle,
} from "@acadia/recorder-react";
import { TranscriptPanel, type Transcript } from "./TranscriptPanel";
import { useAdmin } from "../../_components/AdminGate";
import { formatBytes, formatDuration } from "../shared";

type Detail = {
  recording: {
    id: string;
    created_at: string;
    participant: string;
    participant_label: string | null;
    invite_note: string | null;
    status: "recording" | "complete";
    duration_ms: number | null;
    bytes: number;
    received: Record<string, number>;
    user_agent: string | null;
    consent_version: string | null;
    consented_at: string | null;
    manifest: { startedAt?: number; tracks: { kind: string; chunks: number }[] } | null;
    invite: { participant: string; note: string | null; created_at: string } | null;
  };
  chunks: { dom: ChunkSource[]; audio: ChunkSource[] };
  transcript: Transcript | null;
};

/** Chunks the client reported sending but the server never received (from the manifest). */
function missingChunks(detail: Detail): string | null {
  const m = detail.recording.manifest;
  if (!m) return null;
  const gaps = m.tracks
    .map((t) => ({ kind: t.kind, missing: t.chunks - (detail.chunks[t.kind as "dom" | "audio"]?.length ?? 0) }))
    .filter((g) => g.missing > 0);
  return gaps.length ? gaps.map((g) => `${g.missing} ${g.kind}`).join(", ") : null;
}

export default function RecordingDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  const { password } = useAdmin();
  const [detail, setDetail] = useState<Detail | null>(null);
  const [loaded, setLoaded] = useState<LoadedRecording | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [transcript, setTranscript] = useState<Transcript | null>(null);
  const [currentMs, setCurrentMs] = useState(0);
  const playerRef = useRef<SessionPlayerHandle>(null);

  // Transcript times are on the session clock; the player starts at the first DOM event.
  const replayTranscript = useMemo(() => {
    const shift = loaded?.replayStartMs ?? 0;
    if (!transcript || !shift) return transcript;
    return {
      ...transcript,
      lines: transcript.lines.map((l) => ({ ...l, startMs: Math.max(0, l.startMs - shift), endMs: Math.max(0, l.endMs - shift) })),
    };
  }, [transcript, loaded]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch(`/api/recordings/${id}`, { headers: { "x-admin-password": password } });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
        if (cancelled) return;
        setDetail(data);
        setTranscript(data.transcript ?? null);
        const media = await loadRecording(data.chunks, { startedAt: data.recording.manifest?.startedAt });
        if (!cancelled) setLoaded(media);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [id, password]);

  async function remove() {
    if (!confirm("Permanently delete this recording and its files?")) return;
    const res = await fetch(`/api/recordings/${id}`, { method: "DELETE", headers: { "x-admin-password": password } });
    if (res.ok) router.push("/admin/user-testing");
    else setError(`Delete failed: HTTP ${res.status}`);
  }

  const r = detail?.recording;
  const missing = detail ? missingChunks(detail) : null;
  const segmentCount = detail
    ? new Set([...detail.chunks.dom, ...detail.chunks.audio].map((c) => c.segment ?? 0)).size
    : 0;

  return (
    <PageShell>
      <div className="space-y-4 text-slate-700 dark:text-slate-200">
        <Link href="/admin/user-testing" className="inline-block text-xs text-slate-500 hover:text-blue-600 dark:text-slate-400">
          ← All recordings
        </Link>

        {error && <p className="text-sm text-red-600">{error}</p>}
        {!r && !error && <p className="text-sm text-slate-500">Loading…</p>}

        {r && (
          <>
            <div className="flex items-start justify-between gap-4">
              <div>
                <h1 className="flex flex-wrap items-baseline gap-x-2 text-2xl font-bold text-slate-800 dark:text-white">
                  {r.participant}
                  {r.participant_label && (
                    <span className="text-base font-medium text-slate-500 dark:text-slate-400">· {r.participant_label}</span>
                  )}
                </h1>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  {new Date(r.created_at).toLocaleString()} · {formatDuration(r.duration_ms)} · {formatBytes(r.bytes)} ·{" "}
                  {r.status === "complete" ? "Complete" : "Unfinished (participant left without stopping)"}
                </p>
                {r.invite_note && <p className="mt-1 text-sm">{r.invite_note}</p>}
                {r.invite && (
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    From invite link for {r.invite.participant}, created {new Date(r.invite.created_at).toLocaleDateString()}
                  </p>
                )}
              </div>
              <button onClick={() => void remove()} className="rounded-lg border border-red-300 px-3 py-1.5 text-sm text-red-600 dark:border-red-500/40">
                Delete
              </button>
            </div>

            {missing && (
              <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
                Some chunks never reached the server ({missing}); the replay may have gaps.
              </p>
            )}
            {loaded && loaded.unplayableAudio.length > 0 && (
              <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 dark:bg-amber-500/10 dark:text-amber-300">
                Audio for page load {loaded.unplayableAudio.map((s) => s + 1).join(", ")} can&apos;t be played: its first
                part (which the rest depends on) never reached the server. The screen replay and any other audio still play.
              </p>
            )}

            <div className="rounded-xl border border-slate-200 bg-white/70 p-4 dark:border-white/10 dark:bg-white/5">
              {!loaded && !error && <p className="text-sm text-slate-500">Loading media…</p>}
              {loaded && (
                <SessionPlayer ref={playerRef} events={loaded.events} audio={loaded.audio} onTimeUpdate={setCurrentMs} />
              )}
            </div>

            <TranscriptPanel
              recordingId={r.id}
              password={password}
              transcript={replayTranscript}
              hasAudio={(detail?.chunks.audio.length ?? 0) > 0}
              currentMs={currentMs}
              onSeek={(ms) => playerRef.current?.playFrom(ms)}
              onTranscribed={setTranscript}
            />

            <p className="text-xs text-slate-500">
              {segmentCount} page load{segmentCount === 1 ? "" : "s"}
              {r.consent_version && ` · Consent ${r.consent_version} at ${new Date(r.consented_at ?? r.created_at).toLocaleString()}`}
              {r.user_agent && ` · ${r.user_agent}`}
            </p>
          </>
        )}
      </div>
    </PageShell>
  );
}
