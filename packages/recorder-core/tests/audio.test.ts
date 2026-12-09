import { afterEach, describe, expect, it, vi } from "vitest";
import { AudioTrack } from "../src";
import type { TrackContext } from "../src";

const ctx: TrackContext = { now: () => 0, emit: () => {}, onError: () => {} };

function fakeStream() {
  const track = { stop: vi.fn() };
  return { stream: { getTracks: () => [track] } as unknown as MediaStream, track };
}

afterEach(() => vi.unstubAllGlobals());

describe("AudioTrack", () => {
  it("releases the mic it opened when MediaRecorder fails to start", async () => {
    const { stream, track } = fakeStream();
    vi.stubGlobal("navigator", { mediaDevices: { getUserMedia: async () => stream } });
    vi.stubGlobal(
      "MediaRecorder",
      class {
        static isTypeSupported = () => true;
        addEventListener() {}
        start() {
          throw new Error("boom");
        }
      },
    );

    await expect(new AudioTrack().start(ctx)).rejects.toThrow("boom");
    expect(track.stop).toHaveBeenCalled();
  });

  it("does not stop a caller-provided stream on failure", async () => {
    const { stream, track } = fakeStream();
    vi.stubGlobal("MediaRecorder", { isTypeSupported: () => false });

    await expect(new AudioTrack({ stream }).start(ctx)).rejects.toThrow(/No supported audio/);
    expect(track.stop).not.toHaveBeenCalled();
  });
});
