import { NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";
import { INVITE_TTL_DAYS, jsonError, requireAdmin, safeStartPath } from "@/lib/recordings/server";
import { INVITES_TABLE, type InviteRow, inviteStatus, inviteToken } from "@/lib/recordings/invites";

export const runtime = "nodejs";

const COLUMNS = "id, created_at, participant, note, start_path, expires_at, revoked_at";

/** Admin: create an invite. It is recorded so it can be listed, re-copied and revoked later. */
export async function POST(request: Request): Promise<Response> {
  const denied = requireAdmin(request);
  if (denied) return denied;

  let body: { participant?: unknown; note?: unknown; ttlDays?: unknown; startPath?: unknown };
  try {
    body = await request.json();
  } catch {
    return jsonError(400, "Invalid JSON");
  }
  const participant = typeof body.participant === "string" ? body.participant.trim().slice(0, 100) : "";
  if (!participant) return jsonError(400, "Participant is required");
  const note = typeof body.note === "string" && body.note.trim() ? body.note.trim().slice(0, 500) : null;
  const ttlDays = Math.min(Math.max(Number(body.ttlDays) || INVITE_TTL_DAYS, 1), 90);
  const expiresAt = new Date(Date.now() + ttlDays * 24 * 60 * 60 * 1000).toISOString();

  const { data, error } = await supabase
    .from(INVITES_TABLE)
    .insert({ participant, note, start_path: safeStartPath(body.startPath), expires_at: expiresAt })
    .select(COLUMNS)
    .single<InviteRow>();
  if (error || !data) {
    console.error("[recordings] create invite failed", error);
    return jsonError(500, "Could not create invite");
  }
  return NextResponse.json({ invite: data, token: inviteToken(data) });
}

/** Admin: invite history, newest first, with how many sessions each link started. */
export async function GET(request: Request): Promise<Response> {
  const denied = requireAdmin(request);
  if (denied) return denied;

  const { data, error } = await supabase
    .from(INVITES_TABLE)
    .select(`${COLUMNS}, ut_recordings(count)`)
    .order("created_at", { ascending: false })
    .limit(200);
  if (error) {
    console.error("[recordings] list invites failed", error);
    return jsonError(500, error.message);
  }

  const invites = (data ?? []).map((row) => {
    const { ut_recordings, ...invite } = row as InviteRow & { ut_recordings: { count: number }[] };
    return {
      ...invite,
      sessions: ut_recordings?.[0]?.count ?? 0,
      status: inviteStatus(invite),
      token: inviteToken(invite),
    };
  });
  return NextResponse.json({ invites });
}
