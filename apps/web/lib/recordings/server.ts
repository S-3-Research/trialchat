import { NextResponse } from "next/server";
import { MAX_LABEL_LENGTH } from "./limits";

export const RECORDINGS_BUCKET = "recordings";
export const RECORDINGS_TABLE = "ut_recordings";

/** Matches the bucket's file_size_limit; also stays under Vercel's 4.5MB request body cap. */
export const MAX_CHUNK_BYTES = 4 * 1024 * 1024;
/** Chunks are rejected for sessions older than this, so a leaked upload token goes stale. */
export const MAX_SESSION_MS = 3 * 60 * 60 * 1000;
export const MAX_CHUNKS_PER_TRACK = 5000;
export const INVITE_TTL_DAYS = 30;

export const TRACKS = ["dom", "audio"] as const;
export type TrackName = (typeof TRACKS)[number];

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (s: string) => UUID_RE.test(s);

/** Content types we accept per track, mapped to a file extension. */
export function extensionFor(track: TrackName, contentType: string): string | null {
  const base = contentType.split(";")[0].trim().toLowerCase();
  if (track === "dom") return base === "application/json" ? "json" : null;
  const audio: Record<string, string> = {
    "audio/webm": "webm",
    "audio/mp4": "m4a",
    "audio/ogg": "ogg",
  };
  return audio[base] ?? null;
}

/**
 * `{id}/{track}/{segment}-{seq}_{startMs}.{ext}`. A segment is one page load; seq restarts per
 * segment. Both are zero-padded so lexical listing order is playback order. startMs (relative
 * to the session start, shared by all segments) is kept in the name so unfinished sessions
 * (no manifest) can still be aligned.
 */
export const chunkPath = (
  id: string,
  track: TrackName,
  segment: number,
  seq: number,
  startMs: number,
  ext: string,
) => `${id}/${track}/${String(segment).padStart(3, "0")}-${String(seq).padStart(6, "0")}_${startMs}.${ext}`;

export type ChunkName = { segment: number; seq: number; startMs: number; encoding?: "gzip" };

export function parseChunkName(name: string): ChunkName | null {
  const encoding = name.endsWith(".gz") ? ({ encoding: "gzip" } as const) : {};
  const m = /^(\d+)-(\d+)_(\d+)\.\w+(\.gz)?$/.exec(name);
  if (m) return { segment: Number(m[1]), seq: Number(m[2]), startMs: Number(m[3]), ...encoding };
  // Pre-segment layout: `{seq}_{startMs}.{ext}`.
  const legacy = /^(\d+)_(\d+)\.\w+$/.exec(name);
  return legacy ? { segment: 0, seq: Number(legacy[1]), startMs: Number(legacy[2]) } : null;
}

/** gzip is only accepted for DOM chunks (audio is already compressed); body must be gzip. */
export function isGzip(body: ArrayBuffer): boolean {
  const b = new Uint8Array(body, 0, Math.min(2, body.byteLength));
  return b[0] === 0x1f && b[1] === 0x8b;
}

export const MAX_SEGMENTS = 500;

export { MAX_LABEL_LENGTH };

/** Participant-entered label: optional, single line, no control characters. */
export function cleanLabel(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const label = input
    .replace(/[\u0000-\u001f\u007f]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_LABEL_LENGTH)
    .trim();
  return label || null;
}

/** Only same-origin absolute paths, so invites can't be turned into open redirects. */
export function safeStartPath(input: unknown): string {
  if (typeof input !== "string") return "/";
  const p = input.trim();
  return p.startsWith("/") && !p.startsWith("//") && !p.includes("\\") && p.length <= 500 ? p : "/";
}

export function requireAdmin(request: Request): NextResponse | null {
  const adminPassword = process.env.ADMIN_PASSWORD;
  if (!adminPassword || request.headers.get("x-admin-password") !== adminPassword) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return null;
}

export const jsonError = (status: number, error: string) => NextResponse.json({ error }, { status });
