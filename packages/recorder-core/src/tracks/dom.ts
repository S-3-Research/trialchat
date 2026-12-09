import { record } from "rrweb";
import type { recordOptions } from "rrweb";
import type { Track, TrackContext } from "../types";

export type DomTrackOptions = {
  /** How often buffered events are turned into a chunk. */
  flushIntervalMs?: number;
  /** Take a fresh full snapshot this often so long sessions can be seeked/split. */
  checkoutEveryNms?: number;
  /** Passed through to rrweb. Inputs are masked by default. */
  rrweb?: Omit<recordOptions<unknown>, "emit" | "checkoutEveryNms">;
};

export class DomTrack implements Track {
  readonly kind = "dom" as const;
  readonly mime = "application/json";
  offsetMs = 0;

  private buffer: unknown[] = [];
  private bufferStartMs = 0;
  private stopRecording?: () => void;
  private timer?: ReturnType<typeof setInterval>;
  private ctx?: TrackContext;
  private paused = false;

  constructor(private readonly options: DomTrackOptions = {}) {}

  async start(ctx: TrackContext): Promise<void> {
    this.ctx = ctx;
    this.bufferStartMs = ctx.now();
    this.stopRecording = record({
      maskAllInputs: true,
      blockClass: "rr-block",
      maskTextClass: "rr-mask",
      ...this.options.rrweb,
      checkoutEveryNms: this.options.checkoutEveryNms,
      emit: (event) => {
        if (!this.paused) this.buffer.push(event);
      },
    });
    this.timer = setInterval(() => this.flush(), this.options.flushIntervalMs ?? 5000);
  }

  pause() {
    this.paused = true;
  }

  resume() {
    this.paused = false;
    // Force a full snapshot so replay is consistent across the paused gap.
    record.takeFullSnapshot?.(true);
  }

  async stop(): Promise<void> {
    if (this.timer) clearInterval(this.timer);
    this.stopRecording?.();
    this.flush();
  }

  flush() {
    if (!this.ctx || this.buffer.length === 0) return;
    const events = this.buffer;
    this.buffer = [];
    const startMs = this.bufferStartMs;
    this.bufferStartMs = this.ctx.now();
    this.ctx.emit({
      startMs,
      mime: this.mime,
      body: new Blob([JSON.stringify(events)], { type: this.mime }),
    });
  }
}
