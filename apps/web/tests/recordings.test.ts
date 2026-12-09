import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createInviteToken,
  createUploadToken,
  verifyInviteToken,
  verifyUploadToken,
} from "@/lib/recordings/tokens";
import { chunkPath, cleanLabel, extensionFor, isGzip, parseChunkName, safeStartPath } from "@/lib/recordings/server";

const ID = "3a2f91b6-b13b-4ab4-b5ad-0ef977062f55";

describe("recording tokens", () => {
  const original = process.env.RECORDING_SIGNING_SECRET;
  beforeEach(() => {
    process.env.RECORDING_SIGNING_SECRET = "x".repeat(40);
  });
  afterEach(() => {
    process.env.RECORDING_SIGNING_SECRET = original;
  });

  it("round-trips a valid invite", () => {
    const token = createInviteToken({ participant: "P1", note: "task A", exp: Date.now() + 1000 });
    expect(verifyInviteToken(token)).toMatchObject({ participant: "P1", note: "task A" });
  });

  it("rejects expired, tampered and foreign-secret invites", () => {
    const expired = createInviteToken({ participant: "P1", exp: Date.now() - 1 });
    expect(verifyInviteToken(expired)).toBeNull();

    const token = createInviteToken({ participant: "P1", exp: Date.now() + 1000 });
    const [, sig] = token.split(".");
    const forged = Buffer.from(JSON.stringify({ participant: "admin", exp: Date.now() + 1e9 })).toString("base64url");
    expect(verifyInviteToken(`${forged}.${sig}`)).toBeNull();
    expect(verifyInviteToken("garbage")).toBeNull();

    process.env.RECORDING_SIGNING_SECRET = "y".repeat(40);
    expect(verifyInviteToken(token)).toBeNull();
  });

  it("binds upload tokens to one recording and never accepts an invite signature", () => {
    const token = createUploadToken(ID);
    expect(verifyUploadToken(ID, token)).toBe(true);
    expect(verifyUploadToken("00000000-0000-0000-0000-000000000000", token)).toBe(false);
    expect(verifyUploadToken(ID, null)).toBe(false);
  });

  it("refuses to sign without a strong secret", () => {
    process.env.RECORDING_SIGNING_SECRET = "short";
    expect(() => createUploadToken(ID)).toThrow(/RECORDING_SIGNING_SECRET/);
  });
});

describe("chunk naming", () => {
  it("round-trips segment, seq and start offset and sorts lexically in playback order", () => {
    const a = chunkPath(ID, "audio", 0, 2, 10500, "webm");
    const b = chunkPath(ID, "audio", 0, 10, 50000, "webm");
    const c = chunkPath(ID, "audio", 1, 0, 61000, "webm");
    expect(a).toBe(`${ID}/audio/000-000002_10500.webm`);
    expect([c, b, a].sort()).toEqual([a, b, c]);
    expect(parseChunkName(c.split("/").pop()!)).toEqual({ segment: 1, seq: 0, startMs: 61000 });
    expect(parseChunkName("../evil")).toBeNull();
  });

  it("flags gzip-compressed DOM chunks", () => {
    const p = chunkPath(ID, "dom", 2, 7, 900, "json.gz");
    expect(p).toBe(`${ID}/dom/002-000007_900.json.gz`);
    expect(parseChunkName(p.split("/").pop()!)).toEqual({ segment: 2, seq: 7, startMs: 900, encoding: "gzip" });
    expect(parseChunkName("002-000007_900.json")).not.toHaveProperty("encoding");
  });

  it("detects gzip bodies by magic bytes", () => {
    expect(isGzip(new Uint8Array([0x1f, 0x8b, 8, 0]).buffer)).toBe(true);
    expect(isGzip(new TextEncoder().encode("[{}]").buffer)).toBe(false);
    expect(isGzip(new ArrayBuffer(0))).toBe(false);
  });

  it("still reads the pre-segment layout as segment 0", () => {
    expect(parseChunkName("000002_10500.webm")).toEqual({ segment: 0, seq: 2, startMs: 10500 });
  });

  it("only accepts expected content types per track", () => {
    expect(extensionFor("dom", "application/json")).toBe("json");
    expect(extensionFor("audio", "audio/webm;codecs=opus")).toBe("webm");
    expect(extensionFor("audio", "audio/mp4")).toBe("m4a");
    expect(extensionFor("audio", "text/html")).toBeNull();
    expect(extensionFor("dom", "audio/webm")).toBeNull();
  });
});

describe("safeStartPath", () => {
  it("allows same-origin paths and falls back to / for anything else", () => {
    expect(safeStartPath("/chat?open_chat=1")).toBe("/chat?open_chat=1");
    expect(safeStartPath("https://evil.example")).toBe("/");
    expect(safeStartPath("//evil.example")).toBe("/");
    expect(safeStartPath("/\\evil.example")).toBe("/");
    expect(safeStartPath(undefined)).toBe("/");
  });
});

describe("cleanLabel", () => {
  it("keeps a single trimmed line within the length limit and drops empties", () => {
    expect(cleanLabel("  P07  ")).toBe("P07");
    expect(cleanLabel("Sunny\n\tgroup  B")).toBe("Sunny group B");
    expect(cleanLabel("x".repeat(80))).toHaveLength(60);
    expect(cleanLabel("   ")).toBeNull();
    expect(cleanLabel("\u0000\u0007")).toBeNull();
    expect(cleanLabel(42)).toBeNull();
    expect(cleanLabel(undefined)).toBeNull();
  });
});

vi.mock("@/lib/supabase", () => ({ supabase: {} }));

describe("recorded invites", () => {
  const original = process.env.RECORDING_SIGNING_SECRET;
  beforeEach(() => {
    process.env.RECORDING_SIGNING_SECRET = "x".repeat(40);
  });
  afterEach(() => {
    process.env.RECORDING_SIGNING_SECRET = original;
  });

  const row = {
    id: "11111111-2222-4333-8444-555555555555",
    created_at: "2026-12-08T22:00:00.000Z",
    participant: "Group A",
    note: null,
    start_path: "/chat",
    expires_at: new Date(Date.now() + 86_400_000).toISOString(),
    revoked_at: null,
  };

  it("re-signs to the identical link and carries the invite id", async () => {
    const { inviteToken } = await import("@/lib/recordings/invites");
    const a = inviteToken(row);
    expect(inviteToken({ ...row })).toBe(a);
    expect(verifyInviteToken(a)).toMatchObject({ participant: "Group A", startPath: "/chat", inviteId: row.id });
  });

  it("reports revoked before expired", async () => {
    const { inviteStatus } = await import("@/lib/recordings/invites");
    expect(inviteStatus(row)).toBe("active");
    expect(inviteStatus({ ...row, expires_at: "2020-01-01T00:00:00Z" })).toBe("expired");
    expect(inviteStatus({ ...row, expires_at: "2020-01-01T00:00:00Z", revoked_at: "2026-12-08T22:00:00Z" })).toBe("revoked");
  });
});
