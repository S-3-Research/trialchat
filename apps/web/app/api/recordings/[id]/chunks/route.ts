import { NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";
import {
  MAX_CHUNKS_PER_TRACK,
  MAX_CHUNK_BYTES,
  MAX_SEGMENTS,
  MAX_SESSION_MS,
  RECORDINGS_BUCKET,
  RECORDINGS_TABLE,
  TRACKS,
  type TrackName,
  chunkPath,
  extensionFor,
  isGzip,
  isUuid,
  jsonError,
} from "@/lib/recordings/server";
import { verifyUploadToken } from "@/lib/recordings/tokens";

export const runtime = "nodejs";

/**
 * Upload one chunk. Raw body; metadata in headers (matches recorder-core's HttpUploader):
 * x-upload-token, x-track, x-segment (page load index, default 0), x-seq, x-start-ms, content-type,
 * and optionally x-content-encoding: gzip (DOM only; stored compressed as .json.gz).
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) return jsonError(404, "Not found");
  if (!verifyUploadToken(id, request.headers.get("x-upload-token"))) return jsonError(403, "Forbidden");

  const track = request.headers.get("x-track") as TrackName;
  const segment = Number(request.headers.get("x-segment") ?? "0");
  const seq = Number(request.headers.get("x-seq"));
  const startMs = Number(request.headers.get("x-start-ms"));
  if (!TRACKS.includes(track)) return jsonError(400, "Invalid track");
  if (!Number.isInteger(segment) || segment < 0 || segment >= MAX_SEGMENTS) return jsonError(400, "Invalid segment");
  if (!Number.isInteger(seq) || seq < 0 || seq >= MAX_CHUNKS_PER_TRACK) return jsonError(400, "Invalid seq");
  if (!Number.isInteger(startMs) || startMs < 0 || startMs > MAX_SESSION_MS) return jsonError(400, "Invalid start");

  const contentType = request.headers.get("content-type") ?? "";
  const baseExt = extensionFor(track, contentType);
  if (!baseExt) return jsonError(415, "Unsupported content type");
  const encoding = request.headers.get("x-content-encoding");
  if (encoding && !(encoding === "gzip" && track === "dom")) return jsonError(415, "Unsupported encoding");
  const ext = encoding ? `${baseExt}.gz` : baseExt;

  const declared = Number(request.headers.get("content-length"));
  if (declared > MAX_CHUNK_BYTES) return jsonError(413, "Chunk too large");

  const { data: row, error: rowError } = await supabase
    .from(RECORDINGS_TABLE)
    .select("status, created_at")
    .eq("id", id)
    .maybeSingle();
  if (rowError) return jsonError(500, "Lookup failed");
  if (!row) return jsonError(404, "Not found");
  if (row.status !== "recording") return jsonError(409, "Recording already finished");
  if (Date.now() - new Date(row.created_at).getTime() > MAX_SESSION_MS) return jsonError(410, "Recording expired");

  const body = await request.arrayBuffer();
  if (body.byteLength === 0) return jsonError(400, "Empty chunk");
  if (body.byteLength > MAX_CHUNK_BYTES) return jsonError(413, "Chunk too large");
  if (encoding && !isGzip(body)) return jsonError(400, "Body is not gzip");

  const { error: uploadError } = await supabase.storage
    .from(RECORDINGS_BUCKET)
    .upload(chunkPath(id, track, segment, seq, startMs, ext), body, {
      contentType: encoding ? "application/gzip" : contentType.split(";")[0],
      upsert: false,
    });

  if (uploadError) {
    // A client retry after a lost response: the chunk is already stored, so report success.
    if (/exists|duplicate/i.test(uploadError.message)) return new NextResponse(null, { status: 204 });
    console.error("[recordings] chunk upload failed", uploadError);
    return jsonError(500, "Upload failed");
  }

  const { error: countError } = await supabase.rpc("ut_recordings_add_chunk", {
    p_id: id,
    p_track: track,
    p_bytes: body.byteLength,
  });
  if (countError) console.error("[recordings] chunk count failed", countError);

  return new NextResponse(null, { status: 204 });
}
