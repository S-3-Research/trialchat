import { NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";
import { RECORDINGS_TABLE, cleanLabel, jsonError, requireAdmin } from "@/lib/recordings/server";
import { createUploadToken, verifyInviteToken } from "@/lib/recordings/tokens";
import { checkInvite } from "@/lib/recordings/invites";

export const runtime = "nodejs";

/** Participant starts a recording with a signed invite token. */
export async function POST(request: Request): Promise<Response> {
  let body: { invite?: unknown; startUrl?: unknown; consentVersion?: unknown; label?: unknown };
  try {
    body = await request.json();
  } catch {
    return jsonError(400, "Invalid JSON");
  }
  const invite = typeof body.invite === "string" ? verifyInviteToken(body.invite) : null;
  if (!invite) return jsonError(403, "Invalid or expired invite");
  try {
    const check = await checkInvite(invite);
    if (!check.ok) return jsonError(403, check.reason);
  } catch (e) {
    console.error("[recordings] invite lookup failed", e);
    return jsonError(500, "Could not verify invite");
  }
  const consentVersion =
    typeof body.consentVersion === "string" ? body.consentVersion.trim().slice(0, 50) : "";
  if (!consentVersion) return jsonError(400, "Consent is required");

  const { data, error } = await supabase
    .from(RECORDINGS_TABLE)
    .insert({
      participant: invite.participant,
      invite_note: invite.note ?? null,
      invite_id: invite.inviteId ?? null,
      consent_version: consentVersion,
      participant_label: cleanLabel(body.label),
      consented_at: new Date().toISOString(),
      user_agent: request.headers.get("user-agent")?.slice(0, 500) ?? null,
      start_url: typeof body.startUrl === "string" ? body.startUrl.slice(0, 2000) : null,
    })
    .select("id")
    .single();

  if (error || !data) {
    console.error("[recordings] create failed", error);
    return jsonError(500, "Could not create recording");
  }
  return NextResponse.json({ id: data.id, uploadToken: createUploadToken(data.id) });
}

/** Admin: list recordings, newest first. */
export async function GET(request: Request): Promise<Response> {
  const denied = requireAdmin(request);
  if (denied) return denied;

  const { data, error } = await supabase
    .from(RECORDINGS_TABLE)
    .select("id, created_at, updated_at, participant, participant_label, invite_id, invite_note, status, duration_ms, received, bytes, start_url")
    .order("created_at", { ascending: false })
    .limit(200);

  if (error) {
    console.error("[recordings] list failed", error);
    return jsonError(500, error.message);
  }
  return NextResponse.json({ recordings: data });
}
