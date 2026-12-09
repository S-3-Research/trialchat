/** Whether the runtime can gzip natively (all modern browsers and Node 18+). */
export const canGzip = () => typeof CompressionStream !== "undefined";

export async function gzip(blob: Blob): Promise<Blob> {
  const stream = blob.stream().pipeThrough(new CompressionStream("gzip"));
  return new Response(stream).blob();
}

export async function gunzip(blob: Blob): Promise<Blob> {
  const stream = blob.stream().pipeThrough(new DecompressionStream("gzip"));
  return new Response(stream).blob();
}
