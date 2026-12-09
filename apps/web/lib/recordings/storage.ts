import { supabase } from "@/lib/supabase";
import { type ChunkName, RECORDINGS_BUCKET, TRACKS, parseChunkName } from "./server";

export type ListedChunk = ChunkName & { path: string; name: string };

const bucket = () => supabase.storage.from(RECORDINGS_BUCKET);

export async function listChunks(id: string): Promise<Record<string, ListedChunk[]>> {
  const result: Record<string, ListedChunk[]> = {};
  for (const track of TRACKS) {
    const { data, error } = await bucket().list(`${id}/${track}`, {
      limit: 10000,
      sortBy: { column: "name", order: "asc" },
    });
    if (error) throw error;
    result[track] = (data ?? [])
      .flatMap((f) => {
        const parsed = parseChunkName(f.name);
        return parsed ? [{ ...parsed, name: f.name, path: `${id}/${track}/${f.name}` }] : [];
      })
      .sort((a, b) => a.segment - b.segment || a.seq - b.seq);
  }
  return result;
}

export type TranscriptLine = { startMs: number; endMs: number; text: string; segment: number };
export type Transcript = {
  createdAt: string;
  model: string;
  language?: string;
  lines: TranscriptLine[];
  /** Per-segment problems (e.g. too large); other segments are still transcribed. */
  errors: { segment: number; message: string }[];
};

const TRANSCRIPT_RE = /^transcript-(\d+)\.json$/;

/**
 * Transcripts are written under a new timestamped name each time (never overwritten), because
 * Supabase's Smart CDN may keep serving a cached copy of an overwritten object.
 */
async function listTranscripts(id: string): Promise<string[]> {
  const { data, error } = await bucket().list(id, { limit: 100 });
  if (error) throw error;
  return (data ?? [])
    .map((f) => f.name)
    .filter((n) => TRANSCRIPT_RE.test(n))
    .sort((a, b) => Number(TRANSCRIPT_RE.exec(b)![1]) - Number(TRANSCRIPT_RE.exec(a)![1]));
}

export async function loadTranscript(id: string): Promise<Transcript | null> {
  const [latest] = await listTranscripts(id);
  if (!latest) return null;
  const { data, error } = await bucket().download(`${id}/${latest}`);
  if (error) throw error;
  return JSON.parse(await data.text()) as Transcript;
}

export async function saveTranscript(id: string, transcript: Transcript): Promise<void> {
  const previous = await listTranscripts(id);
  const { error } = await bucket().upload(`${id}/transcript-${Date.now()}.json`, JSON.stringify(transcript), {
    contentType: "application/json",
    upsert: false,
  });
  if (error) throw error;
  if (previous.length) await bucket().remove(previous.map((n) => `${id}/${n}`));
}

/** Every stored object for a recording: chunks and transcripts. */
export async function allObjectPaths(id: string): Promise<string[]> {
  const chunks = await listChunks(id);
  const transcripts = await listTranscripts(id);
  return [...TRACKS.flatMap((t) => chunks[t].map((c) => c.path)), ...transcripts.map((n) => `${id}/${n}`)];
}

export async function downloadObject(path: string): Promise<Buffer> {
  const { data, error } = await bucket().download(path);
  if (error) throw error;
  return Buffer.from(await data.arrayBuffer());
}
