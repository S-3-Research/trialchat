"use client";

import { useState } from "react";

export type TranscriptLine = { startMs: number; endMs: number; text: string; segment: number };
export type Transcript = {
  createdAt: string;
  model: string;
  language?: string;
  lines: TranscriptLine[];
  errors: { segment: number; message: string }[];
};

const HOLD_MS = 2000;

const fmt = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/** Timestamped transcript; clicking a line seeks the player, the current line is highlighted. */
export function TranscriptPanel({
  recordingId,
  password,
  transcript,
  hasAudio,
  currentMs,
  onSeek,
  onTranscribed,
}: {
  recordingId: string;
  password: string;
  transcript: Transcript | null;
  hasAudio: boolean;
  currentMs: number;
  onSeek: (ms: number) => void;
  onTranscribed: (t: Transcript) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function transcribe() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/recordings/${recordingId}/transcribe`, {
        method: "POST",
        headers: { "x-admin-password": password },
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
      onTranscribed(data.transcript);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3 rounded-xl border border-slate-200 bg-white/70 p-4 dark:border-white/10 dark:bg-white/5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-800 dark:text-white">Transcript</h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {transcript
              ? `${transcript.model}${transcript.language ? ` · ${transcript.language}` : ""} · ${new Date(transcript.createdAt).toLocaleString()}`
              : "Audio is sent to OpenAI Whisper for transcription."}
          </p>
        </div>
        {hasAudio && (
          <button
            disabled={busy}
            onClick={() => void transcribe()}
            className="shrink-0 rounded-lg border border-slate-300 px-3 py-1.5 text-sm disabled:opacity-50 dark:border-white/15"
          >
            {busy ? "Transcribing…" : transcript ? "Re-transcribe" : "Transcribe"}
          </button>
        )}
      </div>

      {busy && <p className="text-xs text-slate-500">This can take a minute for long sessions.</p>}
      {error && <p className="text-sm text-red-600">{error}</p>}
      {!hasAudio && <p className="text-sm text-slate-500">This recording has no audio.</p>}
      {transcript?.errors.map((e) => (
        <p key={e.segment} className="text-xs text-amber-700 dark:text-amber-300">
          Page load {e.segment + 1}: {e.message}
        </p>
      ))}
      {transcript && transcript.lines.length === 0 && <p className="text-sm text-slate-500">No speech detected.</p>}

      {transcript && transcript.lines.length > 0 && (
        <ol className="max-h-80 space-y-0.5 overflow-y-auto text-sm">
          {transcript.lines.map((line, i) => {
            // Keep a line lit briefly after it ends so short phrases are visible, until the next starts.
            const next = transcript.lines[i + 1]?.startMs ?? Infinity;
            const active = currentMs >= line.startMs && currentMs < Math.min(next, line.endMs + HOLD_MS);
            return (
              <li key={`${line.segment}-${i}`}>
                <button
                  onClick={() => onSeek(line.startMs)}
                  aria-current={active || undefined}
                  className={`flex w-full gap-3 rounded-md px-2 py-1 text-left hover:bg-slate-100 dark:hover:bg-white/10 ${
                    active ? "bg-blue-50 text-blue-900 dark:bg-blue-500/15 dark:text-blue-100" : ""
                  }`}
                >
                  <span className="shrink-0 tabular-nums text-slate-500 dark:text-slate-400">{fmt(line.startMs)}</span>
                  <span>{line.text}</span>
                </button>
              </li>
            );
          })}
        </ol>
      )}
    </div>
  );
}
