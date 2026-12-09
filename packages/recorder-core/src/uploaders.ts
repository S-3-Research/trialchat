import { canGzip, gzip } from "./compression";
import type { Chunk, SessionManifest, Uploader } from "./types";

/** Keeps everything in memory. Useful for demos and tests. */
export class MemoryUploader implements Uploader {
  chunks: Chunk[] = [];
  manifest?: SessionManifest;

  async putChunk(chunk: Chunk) {
    this.chunks.push(chunk);
  }

  async finish(manifest: SessionManifest) {
    this.manifest = manifest;
  }
}

/**
 * Generic HTTP uploader: POSTs each chunk as the raw body with metadata in
 * headers, and the manifest as JSON. Point it at any backend you own.
 */
export class HttpUploader implements Uploader {
  constructor(
    private readonly options: {
      /** e.g. "/api/recordings" -> POST {base}/{sessionId}/chunks, POST {base}/{sessionId}/finish */
      baseUrl: string;
      headers?: () => Record<string, string> | Promise<Record<string, string>>;
      fetch?: typeof fetch;
      /**
       * Send a chunk with `keepalive` so it survives page unload. Browsers cap the *combined*
       * size of all in-flight keepalive requests at ~64KB and reject anything beyond it, so
       * only enable this while the page is unloading (and for small bodies), never for normal
       * uploads. Decided synchronously per call. Default: never.
       */
      keepalive?: (chunk: Chunk, bodySize: number) => boolean;
      /**
       * Gzip matching chunks before upload (sent with `x-content-encoding: gzip`; the body
       * stays compressed at rest). Decided synchronously per call, so return false while the
       * page is unloading — async compression would not finish in time. Default: off.
       */
      compress?: (chunk: Chunk) => boolean;
    },
  ) {}

  async putChunk(chunk: Chunk) {
    // Decide before the first await: during `pagehide` only this synchronous part is reliable.
    const compress = canGzip() && !!this.options.compress?.(chunk);
    const keepalive = !compress && !!this.options.keepalive?.(chunk, chunk.body.size);
    const body = compress ? await gzip(chunk.body) : chunk.body;
    const init: RequestInit = {
      method: "POST",
      keepalive,
      headers: {
        "content-type": chunk.mime,
        "x-track": chunk.track,
        "x-seq": String(chunk.seq),
        "x-start-ms": String(Math.round(chunk.startMs)),
        ...(compress ? { "x-content-encoding": "gzip" } : {}),
      },
      body,
    };
    let res: Response;
    try {
      res = await this.request(`${chunk.sessionId}/chunks`, init);
    } catch (error) {
      // A keepalive request is rejected outright when the browser's keepalive quota is full.
      if (!keepalive) throw error;
      res = await this.request(`${chunk.sessionId}/chunks`, { ...init, keepalive: false });
    }
    if (!res.ok) throw new Error(`Chunk upload failed: ${res.status}`);
  }

  async finish(manifest: SessionManifest) {
    const res = await this.request(`${manifest.sessionId}/finish`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(manifest),
    });
    if (!res.ok) throw new Error(`Finish failed: ${res.status}`);
  }

  private async request(path: string, init: RequestInit) {
    const extra = (await this.options.headers?.()) ?? {};
    const f = this.options.fetch ?? fetch;
    return f(`${this.options.baseUrl.replace(/\/$/, "")}/${path}`, {
      ...init,
      headers: { ...extra, ...(init.headers as Record<string, string>) },
    });
  }
}
