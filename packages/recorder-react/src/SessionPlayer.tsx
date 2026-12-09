"use client";

import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState, type CSSProperties } from "react";
import { Replayer } from "rrweb";
import "rrweb/dist/style.css";
import type { AudioSegment } from "./loadRecording";

export type SessionPlayerProps = {
  /** rrweb events, sorted by timestamp. */
  events: unknown[];
  /** Mic audio, one entry per segment (page load). Offsets are from the session start. */
  audio?: AudioSegment[];
  className?: string;
  style?: CSSProperties;
  /** Called about every 250ms with the replay position (ms from the first DOM event). */
  onTimeUpdate?: (ms: number) => void;
};

export type SessionPlayerHandle = {
  /** Jump to a position (ms from the first DOM event) and start playing. */
  playFrom(ms: number): void;
};

const SYNC_INTERVAL_MS = 250;
const MAX_DRIFT_S = 0.3;

const fmt = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};

/**
 * Scales the replay (rendered at the recorded viewport size) down to the container's width,
 * re-fitting when the container resizes or the recorded viewport changes mid-session.
 */
function fitToWidth(replayer: Replayer, container: HTMLElement): () => void {
  let size = { width: Number(replayer.iframe.width), height: Number(replayer.iframe.height) };
  const wrapper = replayer.wrapper;
  wrapper.style.transformOrigin = "0 0";

  const apply = () => {
    if (!size.width || !size.height) return;
    const scale = Math.min(1, container.clientWidth / size.width);
    wrapper.style.transform = `scale(${scale})`;
    container.style.height = `${size.height * scale}px`;
  };
  const onResize = (d: unknown) => {
    size = d as { width: number; height: number };
    apply();
  };

  replayer.on("resize", onResize);
  const observer = new ResizeObserver(apply);
  observer.observe(container);
  apply();

  return () => {
    observer.disconnect();
    replayer.off("resize", onResize);
    container.style.height = "";
  };
}

/** Index of the audio segment covering time `t`: the last one that has started. */
function activeSegment(audio: { offsetMs: number }[], t: number): number {
  let active = -1;
  audio.forEach((a, i) => {
    if (a.offsetMs <= t) active = i;
  });
  return active;
}

/** rrweb DOM replay with mic audio kept in sync. The DOM timeline is the master clock. */
export const SessionPlayer = forwardRef<SessionPlayerHandle, SessionPlayerProps>(function SessionPlayer(
  { events, audio, className, style, onTimeUpdate },
  ref,
) {
  const rootRef = useRef<HTMLDivElement>(null);
  const audioRefs = useRef<(HTMLAudioElement | null)[]>([]);
  const replayerRef = useRef<Replayer | null>(null);
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [total, setTotal] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const onTimeUpdateRef = useRef(onTimeUpdate);
  onTimeUpdateRef.current = onTimeUpdate;

  const segments = useMemo(
    () =>
      [...(audio ?? [])]
        .sort((a, b) => a.offsetMs - b.offsetMs)
        .map((a) => ({ offsetMs: a.offsetMs, src: URL.createObjectURL(a.blob) })),
    [audio],
  );
  useEffect(() => () => segments.forEach((s) => URL.revokeObjectURL(s.src)), [segments]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root || events.length < 2) return;
    root.innerHTML = "";
    setError(null);
    setPlaying(false);
    setCurrent(0);

    let replayer: Replayer;
    try {
      replayer = new Replayer(events as ConstructorParameters<typeof Replayer>[0], { root });
    } catch (e) {
      setError(String(e));
      return;
    }
    replayerRef.current = replayer;
    setTotal(replayer.getMetaData().totalTime);
    const unfit = fitToWidth(replayer, root);
    // Render the first frame so the player isn't blank before pressing play.
    replayer.pause(0);

    const onFinish = () => {
      setPlaying(false);
      audioRefs.current.forEach((el) => el?.pause());
    };
    replayer.on("finish", onFinish);

    return () => {
      replayer.off("finish", onFinish);
      unfit();
      replayer.destroy();
      replayerRef.current = null;
    };
  }, [events]);

  // Keep the active audio segment following the DOM clock; covers seeking, the gap before
  // audio starts, and the hand-off between segments after a page reload. Replay time 0 is the
  // first DOM event, which is within a few ms of the session start the offsets are based on.
  useEffect(() => {
    const id = setInterval(() => {
      const replayer = replayerRef.current;
      if (!replayer) return;
      const t = replayer.getCurrentTime();
      setCurrent(t);
      onTimeUpdateRef.current?.(t);

      const active = playing ? activeSegment(segments, t) : -1;
      segments.forEach((seg, i) => {
        const el = audioRefs.current[i];
        if (!el) return;
        if (i !== active) {
          if (!el.paused) el.pause();
          return;
        }
        const expected = (t - seg.offsetMs) / 1000;
        if (Math.abs(el.currentTime - expected) > MAX_DRIFT_S) el.currentTime = expected;
        if (el.paused && !el.ended) el.play().catch((e) => setError(`Audio playback failed: ${e}`));
      });
    }, SYNC_INTERVAL_MS);
    return () => clearInterval(id);
  }, [playing, segments]);

  function toggle() {
    const replayer = replayerRef.current;
    if (!replayer) return;
    if (playing) {
      replayer.pause();
      audioRefs.current.forEach((el) => el?.pause());
      setPlaying(false);
    } else {
      const t = replayer.getCurrentTime();
      replayer.play(t >= total ? 0 : t);
      setPlaying(true);
    }
  }

  useImperativeHandle(ref, () => ({
    playFrom(ms: number) {
      const replayer = replayerRef.current;
      if (!replayer) return;
      const t = Math.max(0, Math.min(ms, total));
      replayer.play(t);
      setCurrent(t);
      setPlaying(true);
    },
  }), [total]);

  function seek(ms: number) {
    const replayer = replayerRef.current;
    if (!replayer) return;
    if (playing) replayer.play(ms);
    else replayer.pause(ms);
    setCurrent(ms);
  }

  if (events.length < 2) {
    return <div className={className} style={style}>Not enough data to replay.</div>;
  }

  const button: CSSProperties = {
    border: "1px solid currentColor",
    borderRadius: 6,
    padding: "4px 12px",
    background: "transparent",
    color: "inherit",
    cursor: "pointer",
    font: "inherit",
  };

  return (
    <div className={className} style={{ display: "flex", flexDirection: "column", gap: 8, ...style }}>
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <button type="button" onClick={toggle} style={button}>
          {playing ? "Pause" : "Play"}
        </button>
        <input
          type="range"
          aria-label="Seek"
          min={0}
          max={total}
          step={100}
          value={Math.min(current, total)}
          onChange={(e) => seek(Number(e.target.value))}
          style={{ flex: 1 }}
        />
        <span style={{ fontVariantNumeric: "tabular-nums", fontSize: 13 }}>
          {fmt(current)} / {fmt(total)}
        </span>
      </div>
      {segments.map((seg, i) => (
        <audio
          key={seg.src}
          ref={(el) => {
            audioRefs.current[i] = el;
          }}
          src={seg.src}
          preload="auto"
        />
      ))}
      {segments.length === 0 && <span style={{ fontSize: 12, opacity: 0.7 }}>No audio in this recording.</span>}
      {error && <span style={{ fontSize: 12, color: "#dc2626" }}>{error}</span>}
      <div ref={rootRef} style={{ overflow: "hidden", border: "1px solid rgba(127,127,127,.3)", borderRadius: 6 }} />
    </div>
  );
});
