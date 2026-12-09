import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Stateless signed tokens for user-testing recordings.
 * - invite: admin-generated link that lets a participant start a recording.
 * - upload: issued per recording; authorizes chunk/finish uploads for that id only.
 */

export type InvitePayload = {
  participant: string;
  note?: string;
  startPath?: string;
  exp: number;
  /** ut_invites row id; absent on links created before invites were recorded. */
  inviteId?: string;
};

function secret(): string {
  const s = process.env.RECORDING_SIGNING_SECRET;
  if (!s || s.length < 32) throw new Error("RECORDING_SIGNING_SECRET is not configured (min 32 chars)");
  return s;
}

const b64url = (buf: Buffer | string) => Buffer.from(buf).toString("base64url");

function sign(kind: string, data: string): string {
  return createHmac("sha256", secret()).update(`${kind}:${data}`).digest("base64url");
}

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

/** Fixed key order, so re-signing the same invite always yields the same link. */
export function createInviteToken(payload: InvitePayload): string {
  const { participant, note, startPath, exp, inviteId } = payload;
  const data = b64url(JSON.stringify({ participant, note, startPath, exp, inviteId }));
  return `${data}.${sign("invite", data)}`;
}

export function verifyInviteToken(token: string, now = Date.now()): InvitePayload | null {
  const [data, sig] = token.split(".");
  if (!data || !sig || !safeEqual(sig, sign("invite", data))) return null;
  try {
    const payload = JSON.parse(Buffer.from(data, "base64url").toString()) as InvitePayload;
    if (typeof payload.participant !== "string" || typeof payload.exp !== "number") return null;
    return payload.exp > now ? payload : null;
  } catch {
    return null;
  }
}

export function createUploadToken(recordingId: string): string {
  return sign("upload", recordingId);
}

export function verifyUploadToken(recordingId: string, token: string | null): boolean {
  return !!token && safeEqual(token, createUploadToken(recordingId));
}
