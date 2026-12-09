import { describe, expect, it, vi } from "vitest";
import { HttpUploader, gunzip } from "../src";

const chunk = (size: number) => ({
  sessionId: "s1",
  track: "dom" as const,
  seq: 3,
  startMs: 1234.6,
  mime: "application/json",
  body: new Blob([new Uint8Array(size)]),
});

describe("HttpUploader", () => {
  it("sends metadata headers and uses keepalive only when the predicate allows it", async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 204 }));
    const uploader = new HttpUploader({
      baseUrl: "/api/recordings/",
      headers: () => ({ "x-upload-token": "t" }),
      keepalive: (_c, size) => size <= 100,
      fetch: fetchMock as unknown as typeof fetch,
    });

    await uploader.putChunk(chunk(50));
    await uploader.putChunk(chunk(500));

    const [url, small] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    const [, large] = fetchMock.mock.calls[1] as unknown as [string, RequestInit];
    expect(url).toBe("/api/recordings/s1/chunks");
    expect(small.keepalive).toBe(true);
    expect(large.keepalive).toBe(false);
    expect(small.headers).toMatchObject({ "x-upload-token": "t", "x-seq": "3", "x-start-ms": "1235", "x-track": "dom" });
  });

  it("throws on non-2xx so the session retries", async () => {
    const uploader = new HttpUploader({
      baseUrl: "/x",
      fetch: (async () => new Response(null, { status: 500 })) as typeof fetch,
    });
    await expect(uploader.putChunk(chunk(1))).rejects.toThrow(/500/);
  });

  it("gzips while the page is alive and sends raw with keepalive while unloading", async () => {
    const fetchMock = vi.fn(async () => new Response(null, { status: 204 }));
    let unloading = false;
    const json = JSON.stringify(Array.from({ length: 500 }, (_, i) => ({ type: 3, timestamp: i, data: { source: 2 } })));
    const uploader = new HttpUploader({
      baseUrl: "/x",
      keepalive: () => unloading,
      compress: (c) => c.track === "dom" && !unloading,
      fetch: fetchMock as unknown as typeof fetch,
    });
    const domChunk = { ...chunk(0), body: new Blob([json], { type: "application/json" }) };

    await uploader.putChunk(domChunk);
    const [, compressed] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    const sent = compressed.body as Blob;
    expect(compressed.headers).toMatchObject({ "x-content-encoding": "gzip", "content-type": "application/json" });
    expect(sent.size).toBeLessThan(json.length / 5);
    expect(compressed.keepalive).toBe(false); // normal uploads never use the shared keepalive quota
    expect(await (await gunzip(sent)).text()).toBe(json);

    unloading = true;
    await uploader.putChunk(domChunk);
    const [, raw] = fetchMock.mock.calls[1] as unknown as [string, RequestInit];
    expect(raw.headers).not.toHaveProperty("x-content-encoding");
    expect(raw.body).toBe(domChunk.body);
    expect(raw.keepalive).toBe(true);
  });

  it("retries without keepalive when the browser rejects the keepalive request", async () => {
    const calls: boolean[] = [];
    const fetchMock = (async (_url: string, init: RequestInit) => {
      calls.push(!!init.keepalive);
      if (init.keepalive) throw new TypeError("Failed to fetch");
      return new Response(null, { status: 204 });
    }) as typeof fetch;
    const uploader = new HttpUploader({ baseUrl: "/x", keepalive: () => true, fetch: fetchMock });
    await uploader.putChunk(chunk(10));
    expect(calls).toEqual([true, false]);
  });
});
