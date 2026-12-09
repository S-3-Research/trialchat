import { NextResponse } from "next/server";
import OpenAI, { toFile } from "openai";
import { supabase } from "@/lib/supabase";
import { RECORDINGS_TABLE, isUuid, jsonError, requireAdmin } from "@/lib/recordings/server";
import {
  type ListedChunk,
  type Transcript,
  type TranscriptLine,
  downloadObject,
  listChunks,
  saveTranscript,
} from "@/lib/recordings/storage";
import { type WhisperSegment, type WhisperWord, buildLines } from "@/lib/recordings/transcriptLines";

export const runtime = "nodejs";
// Long sessions take a while to transcribe; Vercel caps this by plan (Hobby: 60s).
export const maxDuration = 300;

const MODEL = "whisper-1";
/** OpenAI's upload limit is 25MB; leave headroom for multipart overhead. */
const MAX_AUDIO_BYTES = 24 * 1024 * 1024;

const AUDIO_MIME: Record<string, string> = { webm: "audio/webm", m4a: "audio/mp4", ogg: "audio/ogg" };

function groupBySegment(chunks: ListedChunk[]): Map<number, ListedChunk[]> {
  const groups = new Map<number, ListedChunk[]>();
  for (const c of chunks) groups.set(c.segment, [...(groups.get(c.segment) ?? []), c]);
  return groups;
}

/**
 * Admin: transcribe a recording's audio with Whisper. Each segment (page load) is one audio
 * file; line timestamps are shifted onto the session timeline so they line up with the replay.
 * Re-running replaces the previous transcript.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = requireAdmin(request);
  if (denied) return denied;
  const { id } = await params;
  if (!isUuid(id)) return jsonError(404, "Not found");
  if (!process.env.OPENAI_API_KEY) return jsonError(500, "OPENAI_API_KEY is not configured");

  const { data: row, error } = await supabase.from(RECORDINGS_TABLE).select("id").eq("id", id).maybeSingle();
  if (error) return jsonError(500, error.message);
  if (!row) return jsonError(404, "Not found");

  const { audio } = await listChunks(id);
  if (!audio.length) return jsonError(400, "This recording has no audio");

  const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
  const lines: TranscriptLine[] = [];
  const errors: Transcript["errors"] = [];
  let language: string | undefined;

  for (const [segment, chunks] of groupBySegment(audio)) {
    if (chunks[0].seq !== 0) {
      errors.push({ segment, message: "The first part of this audio never reached the server, so it can't be decoded" });
      continue;
    }
    try {
      const buffers = await Promise.all(chunks.map((c) => downloadObject(c.path)));
      const file = Buffer.concat(buffers);
      if (file.byteLength > MAX_AUDIO_BYTES) {
        errors.push({ segment, message: `Audio too long to transcribe (${Math.round(file.byteLength / 1e6)}MB > 24MB)` });
        continue;
      }
      const ext = chunks[0].name.split(".").pop() ?? "webm";
      const result = (await openai.audio.transcriptions.create({
        file: await toFile(file, `segment-${segment}.${ext}`, { type: AUDIO_MIME[ext] ?? "audio/webm" }),
        model: MODEL,
        response_format: "verbose_json",
        // Word timestamps let lines start when speech starts, not where Whisper's ~30s windows begin.
        timestamp_granularities: ["word", "segment"],
      })) as unknown as { language?: string; segments?: WhisperSegment[]; words?: WhisperWord[] };

      language ??= result.language;
      const offsetMs = chunks[0].startMs;
      for (const l of buildLines(result.segments ?? [], result.words ?? [])) {
        lines.push({
          segment,
          startMs: Math.round(offsetMs + l.start * 1000),
          endMs: Math.round(offsetMs + l.end * 1000),
          text: l.text,
        });
      }
    } catch (e) {
      console.error(`[recordings] transcribe segment ${segment} failed`, e);
      errors.push({ segment, message: e instanceof Error ? e.message : String(e) });
    }
  }

  const transcript: Transcript = {
    createdAt: new Date().toISOString(),
    model: MODEL,
    language,
    lines: lines.sort((a, b) => a.startMs - b.startMs),
    errors,
  };
  try {
    await saveTranscript(id, transcript);
  } catch (e) {
    console.error("[recordings] save transcript failed", e);
    return jsonError(500, "Transcribed, but could not save the transcript");
  }
  return NextResponse.json({ transcript });
}
