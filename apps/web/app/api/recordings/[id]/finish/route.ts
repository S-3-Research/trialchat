import { NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";
import { RECORDINGS_TABLE, TRACKS, isUuid, jsonError } from "@/lib/recordings/server";
import { verifyUploadToken } from "@/lib/recordings/tokens";

export const runtime = "nodejs";

const MAX_MANIFEST_BYTES = 64 * 1024;

type Manifest = {
  sessionId: string;
  startedAt: number;
  durationMs: number;
  tracks: { kind: string; mime: string; chunks: number; offsetMs: number }[];
  meta: Record<string, unknown>;
};

function isManifest(m: unknown, id: string): m is Manifest {
  const x = m as Manifest;
  return (
    !!x &&
    x.sessionId === id &&
    Number.isFinite(x.startedAt) &&
    Number.isFinite(x.durationMs) &&
    Array.isArray(x.tracks) &&
    x.tracks.every(
      (t) =>
        (TRACKS as readonly string[]).includes(t.kind) &&
        typeof t.mime === "string" &&
        Number.isInteger(t.chunks) &&
        Number.isFinite(t.offsetMs),
    )
  );
}

/** Mark a recording complete and store its manifest. Body: recorder-core SessionManifest. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) return jsonError(404, "Not found");
  if (!verifyUploadToken(id, request.headers.get("x-upload-token"))) return jsonError(403, "Forbidden");

  const text = await request.text();
  if (text.length > MAX_MANIFEST_BYTES) return jsonError(413, "Manifest too large");
  let manifest: unknown;
  try {
    manifest = JSON.parse(text);
  } catch {
    return jsonError(400, "Invalid JSON");
  }
  if (!isManifest(manifest, id)) return jsonError(400, "Invalid manifest");

  const { data, error } = await supabase
    .from(RECORDINGS_TABLE)
    .update({
      status: "complete",
      duration_ms: Math.round(manifest.durationMs),
      manifest,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("status", "recording")
    .select("id");

  if (error) {
    console.error("[recordings] finish failed", error);
    return jsonError(500, "Finish failed");
  }
  if (!data?.length) return jsonError(409, "Recording not found or already finished");
  return new NextResponse(null, { status: 204 });
}
