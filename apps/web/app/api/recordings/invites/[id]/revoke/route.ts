import { NextResponse } from "next/server";
import { supabase } from "@/lib/supabase";
import { isUuid, jsonError, requireAdmin } from "@/lib/recordings/server";
import { INVITES_TABLE } from "@/lib/recordings/invites";

export const runtime = "nodejs";

/** Admin: turn off an invite link. Sessions already recorded with it are kept. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const denied = requireAdmin(request);
  if (denied) return denied;
  const { id } = await params;
  if (!isUuid(id)) return jsonError(404, "Not found");

  const { data, error } = await supabase
    .from(INVITES_TABLE)
    .update({ revoked_at: new Date().toISOString() })
    .eq("id", id)
    .is("revoked_at", null)
    .select("id, revoked_at");
  if (error) return jsonError(500, error.message);
  if (!data?.length) return jsonError(404, "Invite not found or already revoked");
  return NextResponse.json(data[0]);
}
