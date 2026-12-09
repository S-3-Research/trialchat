import { NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";
import {
  type ChunkName,
  RECORDINGS_BUCKET,
  RECORDINGS_TABLE,
  TRACKS,
  isUuid,
  jsonError,
  requireAdmin,
} from "@/lib/recordings/server";
import { allObjectPaths, listChunks, loadTranscript } from "@/lib/recordings/storage";

export const runtime = "nodejs";

// The player fetches every chunk on load, so a short TTL is enough.
const SIGNED_URL_TTL_S = 15 * 60;

/** Admin: recording metadata, short-lived signed URLs for every chunk, and the transcript. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = requireAdmin(request);
  if (denied) return denied;
  const { id } = await params;
  if (!isUuid(id)) return jsonError(404, "Not found");

  const { data: recording, error } = await supabase
    .from(RECORDINGS_TABLE)
    .select("*, invite:ut_invites(participant, note, created_at)")
    .eq("id", id)
    .maybeSingle();
  if (error) return jsonError(500, error.message);
  if (!recording) return jsonError(404, "Not found");

  try {
    const [listed, transcript] = await Promise.all([listChunks(id), loadTranscript(id)]);
    const chunks: Record<string, (ChunkName & { url: string })[]> = {};
    for (const track of TRACKS) {
      const files = listed[track];
      if (!files.length) {
        chunks[track] = [];
        continue;
      }
      const { data: signed, error: signError } = await supabase.storage
        .from(RECORDINGS_BUCKET)
        .createSignedUrls(files.map((f) => f.path), SIGNED_URL_TTL_S);
      if (signError) throw signError;
      chunks[track] = files.flatMap((f, i) => {
        const url = signed[i]?.signedUrl;
        return url ? [{ segment: f.segment, seq: f.seq, startMs: f.startMs, encoding: f.encoding, url }] : [];
      });
    }
    return NextResponse.json({ recording, chunks, transcript });
  } catch (e) {
    console.error("[recordings] detail failed", e);
    return jsonError(500, "Could not load recording files");
  }
}

/**
 * Admin: permanently delete a recording, its chunks and transcripts. Supabase's Smart CDN keeps
 * serving already-cached objects via previously issued signed URLs for ~1 minute after deletion.
 */
export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = requireAdmin(request);
  if (denied) return denied;
  const { id } = await params;
  if (!isUuid(id)) return jsonError(404, "Not found");

  try {
    const paths = await allObjectPaths(id);
    if (paths.length) {
      const { error } = await supabase.storage.from(RECORDINGS_BUCKET).remove(paths);
      if (error) throw error;
    }
  } catch (e) {
    console.error("[recordings] delete files failed", e);
    return jsonError(500, "Could not delete files");
  }

  const { error } = await supabase.from(RECORDINGS_TABLE).delete().eq("id", id);
  if (error) return jsonError(500, error.message);
  return new NextResponse(null, { status: 204 });
}
