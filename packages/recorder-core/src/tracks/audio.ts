import { pickAudioMimeType } from "../mime";
import type { Track, TrackContext } from "../types";

export type AudioTrackOptions = {
  /** Chunk length passed to MediaRecorder.start(). */
  timesliceMs?: number;
  audioBitsPerSecond?: number;
  constraints?: MediaTrackConstraints;
  /** Reuse an existing stream (e.g. from a mic-permission step). It is not stopped by the track. */
  stream?: MediaStream;
  /** Receives the live stream, e.g. to drive a level meter. */
  onStream?: (stream: MediaStream) => void;
};

export class AudioTrack implements Track {
  readonly kind = "audio" as const;
  mime = "audio/webm";
  offsetMs = 0;

  private recorder?: MediaRecorder;
  private stream?: MediaStream;
  private ownsStream = false;

  constructor(private readonly options: AudioTrackOptions = {}) {}

  async start(ctx: TrackContext): Promise<void> {
    if (this.options.stream) {
      this.stream = this.options.stream;
    } else {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, ...this.options.constraints },
      });
      this.ownsStream = true;
    }
    this.options.onStream?.(this.stream);

    // The session only stops tracks that started successfully, so release the mic here on failure.
    try {
      await this.startRecorder(this.stream, ctx);
    } catch (error) {
      this.recorder = undefined;
      this.releaseStream();
      throw error;
    }
  }

  private async startRecorder(stream: MediaStream, ctx: TrackContext) {
    const mimeType = pickAudioMimeType();
    if (!mimeType) throw new Error("No supported audio recording format in this browser");
    this.mime = mimeType;

    const recorder = new MediaRecorder(stream, {
      mimeType,
      audioBitsPerSecond: this.options.audioBitsPerSecond,
    });
    this.recorder = recorder;

    let chunkStartMs = ctx.now();
    recorder.addEventListener("start", () => {
      this.offsetMs = ctx.now();
      chunkStartMs = this.offsetMs;
    });
    recorder.addEventListener("dataavailable", (e) => {
      if (e.data.size === 0) return;
      ctx.emit({ startMs: chunkStartMs, mime: this.mime, body: e.data });
      chunkStartMs = ctx.now();
    });
    recorder.addEventListener("error", (e) => ctx.onError((e as ErrorEvent).error ?? e));

    const started = new Promise<void>((resolve) =>
      recorder.addEventListener("start", () => resolve(), { once: true }),
    );
    recorder.start(this.options.timesliceMs ?? 5000);
    await started;
  }

  pause() {
    if (this.recorder?.state === "recording") this.recorder.pause();
  }

  resume() {
    if (this.recorder?.state === "paused") this.recorder.resume();
  }

  /** Best effort: the resulting `dataavailable` is async and may not fire during unload. */
  flush() {
    if (this.recorder?.state === "recording") this.recorder.requestData();
  }

  async stop(): Promise<void> {
    const recorder = this.recorder;
    if (recorder && recorder.state !== "inactive") {
      // The final dataavailable fires before "stop".
      await new Promise<void>((resolve) => {
        recorder.addEventListener("stop", () => resolve(), { once: true });
        recorder.stop();
      });
    }
    this.releaseStream();
  }

  private releaseStream() {
    if (this.ownsStream) this.stream?.getTracks().forEach((t) => t.stop());
  }
}
