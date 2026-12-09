import { gunzip } from "@acadia/recorder-core";

/**
 * A chunk as stored by an Uploader: either already in memory or fetchable by URL.
 * `segment` is the page-load index for recordings that continue across reloads (default 0).
 */
export type ChunkSource = {
  segment?: number;
  seq: number;
  startMs: number;
  /** Set when the stored body is gzip-compressed (see HttpUploader's `compress`). */
  encoding?: "gzip";
  body?: Blob;
  url?: string;
};

/**
 * One continuous audio file (a MediaRecorder run). `offsetMs` is on the replay timeline:
 * milliseconds after the first DOM event, which is what SessionPlayer uses as time 0.
 */
export type AudioSegment = { segment: number; blob: Blob; offsetMs: number };

export type LoadedRecording = {
  events: unknown[];
  audio: AudioSegment[];
  /**
   * How far the replay's time 0 (first DOM event) is after the session start. Chunk offsets and
   * anything else measured from the session start (e.g. transcript timestamps) must subtract
   * this to line up with the replay. It is non-zero when DOM capture began after the session
   * clock started, e.g. the page navigation that follows a consent screen.
   */
  replayStartMs: number;
  /**
   * Segments whose first audio chunk never arrived. That chunk carries the container header,
   * so the rest of the segment can't be decoded and is left out of `audio`.
   */
  unplayableAudio: number[];
};

async function toBlob(c: ChunkSource, fetchImpl: typeof fetch): Promise<Blob> {
  let blob = c.body;
  if (!blob) {
    if (!c.url) throw new Error(`Chunk ${c.segment ?? 0}/${c.seq} has neither body nor url`);
    const res = await fetchImpl(c.url);
    if (!res.ok) throw new Error(`Failed to fetch chunk ${c.segment ?? 0}/${c.seq}: ${res.status}`);
    blob = await res.blob();
  }
  return c.encoding === "gzip" ? gunzip(blob) : blob;
}

const order = (a: ChunkSource, b: ChunkSource) => (a.segment ?? 0) - (b.segment ?? 0) || a.seq - b.seq;

/** A retry can store the same chunk twice (e.g. raw, then gzipped); keep one per segment/seq. */
function dedupe(list: ChunkSource[]): ChunkSource[] {
  const seen = new Set<string>();
  return [...list].sort(order).filter((c) => {
    const key = `${c.segment ?? 0}:${c.seq}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * Reassembles uploaded chunks for playback. DOM events from all segments merge into one
 * timeline (they carry absolute timestamps). Audio stays one file per segment, because each
 * MediaRecorder run is a separate container; its offset is its first chunk's start, so
 * unfinished sessions (no manifest) still align.
 */
export async function loadRecording(
  chunks: { dom: ChunkSource[]; audio: ChunkSource[] },
  options: {
    fetch?: typeof fetch;
    /** Epoch ms the session clock started (the manifest's `startedAt`), when known. */
    startedAt?: number;
  } = {},
): Promise<LoadedRecording> {
  const fetchImpl = options.fetch ?? fetch;
  const dom = dedupe(chunks.dom);
  const firstSeq = new Map<number, number>();
  for (const c of chunks.audio) firstSeq.set(c.segment ?? 0, Math.min(firstSeq.get(c.segment ?? 0) ?? Infinity, c.seq));
  const unplayableAudio = [...firstSeq].filter(([, seq]) => seq !== 0).map(([segment]) => segment).sort((a, b) => a - b);
  const audio = dedupe(chunks.audio).filter((c) => !unplayableAudio.includes(c.segment ?? 0));

  const [domBlobs, audioBlobs] = await Promise.all([
    Promise.all(dom.map((c) => toBlob(c, fetchImpl))),
    Promise.all(audio.map((c) => toBlob(c, fetchImpl))),
  ]);

  type Ev = { timestamp: number };
  const perChunk = await Promise.all(domBlobs.map(async (b) => JSON.parse(await b.text()) as Ev[]));
  const events = perChunk.flat().sort((a, b) => a.timestamp - b.timestamp);

  // Without a manifest, recover the session start from a segment's first DOM chunk: rrweb emits
  // its first events the instant capture starts, i.e. at that chunk's startMs.
  const first = dom.findIndex((c, i) => c.seq === 0 && perChunk[i].length > 0);
  const inferredStart = first >= 0 ? perChunk[first][0].timestamp - dom[first].startMs : undefined;
  const startedAt = options.startedAt ?? inferredStart;
  const replayStartMs = startedAt !== undefined && events.length ? Math.max(0, events[0].timestamp - startedAt) : 0;

  const segments = new Map<number, { offsetMs: number; parts: Blob[] }>();
  audio.forEach((c, i) => {
    const key = c.segment ?? 0;
    const entry = segments.get(key) ?? { offsetMs: c.startMs, parts: [] };
    entry.parts.push(audioBlobs[i]);
    segments.set(key, entry);
  });

  return {
    events,
    unplayableAudio,
    replayStartMs,
    audio: [...segments.entries()].map(([segment, { offsetMs, parts }]) => ({
      segment,
      offsetMs: offsetMs - replayStartMs,
      blob: new Blob(parts, { type: parts[0].type || "audio/webm" }),
    })),
  };
}
