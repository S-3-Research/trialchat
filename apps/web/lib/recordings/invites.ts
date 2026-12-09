import { supabase } from "@/lib/supabase";
import { createInviteToken, type InvitePayload } from "./tokens";

export const INVITES_TABLE = "ut_invites";

export type InviteRow = {
  id: string;
  created_at: string;
  participant: string;
  note: string | null;
  start_path: string;
  expires_at: string;
  revoked_at: string | null;
};

/** Re-signs the link for a stored invite; identical to the one issued when it was created. */
export function inviteToken(row: InviteRow): string {
  return createInviteToken({
    participant: row.participant,
    note: row.note ?? undefined,
    startPath: row.start_path,
    exp: Date.parse(row.expires_at),
    inviteId: row.id,
  });
}

export type InviteStatus = "active" | "revoked" | "expired";

export const inviteStatus = (row: Pick<InviteRow, "revoked_at" | "expires_at">, now = Date.now()): InviteStatus =>
  row.revoked_at ? "revoked" : Date.parse(row.expires_at) <= now ? "expired" : "active";

/**
 * A valid signature isn't enough for recorded invites: the admin may have revoked it since.
 * Links issued before invites were recorded (no inviteId) remain valid until they expire.
 */
export async function checkInvite(payload: InvitePayload): Promise<{ ok: true } | { ok: false; reason: string }> {
  if (!payload.inviteId) return { ok: true };
  const { data, error } = await supabase
    .from(INVITES_TABLE)
    .select("revoked_at, expires_at")
    .eq("id", payload.inviteId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return { ok: false, reason: "This invite link no longer exists." };
  const status = inviteStatus(data);
  if (status === "revoked") return { ok: false, reason: "This invite link has been turned off." };
  if (status === "expired") return { ok: false, reason: "This invite link has expired." };
  return { ok: true };
}
