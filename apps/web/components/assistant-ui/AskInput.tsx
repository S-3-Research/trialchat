"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type KeyboardEvent,
  type MutableRefObject,
  type ReactNode,
} from "react";
import { useAui, useAuiState } from "@assistant-ui/react";
import type { DictationAdapter } from "@assistant-ui/react";
import { ArrowUp, Mic, Square } from "lucide-react";
import { Tooltip } from "@/components/ui/Tooltip";
import { ThinkingRing } from "@/components/ui/ThinkingRing";
import { VOICE_INPUT_ERROR_EVENT, micStore } from "@/lib/voiceDictationAdapters";

/**
 * One ask box, three places: the Chat composer (thread.tsx, bound to the
 * runtime composer), the trial details footer and the Trials list dock
 * (both `StandaloneAskInput`, local draft + send callback). They share
 * these classes so they stay pixel-identical. Only one is ever on screen:
 * the standalone ones appear only while Chat isn't docked beside Trials
 * (see MobileDockContext).
 */
/** Width cap for the ask rows outside Chat (Trials list, details), centred: wide panes (tablet, fullscreen) shouldn't stretch the box. The Chat composer follows its message column instead. */
export const ASK_ROW_CLASS = "mx-auto w-full max-w-2xl";

/**
 * The ask bar's raised material, shared by the box, the round dock buttons
 * and the suggestion bubbles: a 1px top highlight (light catching the edge),
 * a tight contact shadow and a soft ambient one.
 */
export const ASK_RAISED_SHADOW =
  "shadow-[inset_0_1px_0_rgb(255_255_255/0.9),0_1px_2px_rgb(15_23_42/0.06),0_12px_32px_-8px_rgb(30_41_59/0.16)] dark:shadow-[inset_0_1px_0_rgb(255_255_255/0.06),0_1px_2px_rgb(0_0_0/0.4),0_12px_32px_-8px_rgb(0_0_0/0.5)]";
// Focused: the same, plus a soft blue glow — "ready to type".
const ASK_FOCUS_SHADOW =
  "focus-within:shadow-[inset_0_1px_0_rgb(255_255_255/0.9),0_1px_2px_rgb(15_23_42/0.06),0_12px_32px_-8px_rgb(30_41_59/0.16),0_0_0_4px_rgb(59_130_246/0.12)] dark:focus-within:shadow-[inset_0_1px_0_rgb(255_255_255/0.06),0_1px_2px_rgb(0_0_0/0.4),0_12px_32px_-8px_rgb(0_0_0/0.5),0_0_0_4px_rgb(96_165_250/0.16)]";

// Text inputs are 16px on touch devices: iOS zooms the page into anything smaller on focus.
// Content sits on the bottom edge, so a scope row appearing above grows the box upward without nudging the input line.
export const ASK_PILL_CLASS =
  `relative flex flex-col justify-end gap-1.5 min-h-14 rounded-[26px] border border-slate-200/80 dark:border-slate-700/70 bg-white dark:bg-slate-900 pl-3 pr-2.5 py-2 focus-within:border-blue-400 dark:focus-within:border-blue-500 transition-[border-color,box-shadow] duration-150 ${ASK_RAISED_SHADOW} ${ASK_FOCUS_SHADOW}`;
export const ASK_TEXTAREA_CLASS =
  "flex-1 min-w-0 resize-none bg-transparent outline-none text-base pointer-fine:text-[15px] leading-[1.5] text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 max-h-40 px-2 py-[7px] sidebar-scrollbar disabled:cursor-not-allowed";
export const ASK_TRANSCRIPT_CLASS = "px-2 text-[13px] text-blue-500 dark:text-blue-400 italic";
export const ASK_MIC_CLASS =
  "shrink-0 flex items-center justify-center w-9 h-9 rounded-full border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-blue-600 hover:border-blue-300 dark:text-slate-500 dark:hover:text-blue-400 transition-colors disabled:opacity-30";
export const ASK_MIC_STOP_CLASS =
  "shrink-0 flex items-center justify-center w-9 h-9 rounded-full border border-blue-300 bg-blue-50 text-blue-600 dark:bg-blue-500/10 dark:border-blue-500/40 dark:text-blue-400 transition-colors";
export const ASK_CANCEL_CLASS =
  "shrink-0 flex items-center justify-center w-9 h-9 rounded-full bg-slate-800 text-white hover:bg-slate-700 transition-colors";
// A slight top-lit gradient and a blue drop shadow, so the one action in the box reads as a raised key.
export const ASK_SEND_CLASS =
  "shrink-0 flex items-center justify-center w-9 h-9 rounded-full bg-gradient-to-b from-blue-500 to-blue-600 text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.28),0_2px_6px_-1px_rgb(37_99_235/0.45)] hover:to-blue-700 active:scale-[0.94] transition-transform duration-100 disabled:opacity-30 disabled:shadow-none disabled:active:scale-100";

const ASK_SUGGEST_CLASS =
  "shrink-0 flex items-center justify-center w-9 h-9 rounded-full bg-blue-50 text-blue-600 hover:bg-blue-100 dark:bg-blue-500/15 dark:text-blue-300 dark:hover:bg-blue-500/25 transition-[background-color,scale] duration-150 active:scale-[0.95] aria-expanded:bg-blue-100 dark:aria-expanded:bg-blue-500/25";
// Same reading size as the input itself: these are whole sentences, not chip labels.
// Frosted glass at a high enough tint (85%) that list text behind can't hurt legibility; solid under reduced transparency.
const ASK_BUBBLE_CLASS =
  `flex max-w-full items-start gap-2.5 rounded-[22px] border border-slate-200/80 dark:border-slate-700/70 bg-white/85 dark:bg-slate-900/85 backdrop-blur-xl backdrop-saturate-150 px-4 py-3 text-left text-base pointer-fine:text-[15px] leading-snug text-slate-700 dark:text-slate-200 ${ASK_RAISED_SHADOW} outline-none select-none hover:border-blue-300 hover:bg-blue-50/90 focus-visible:border-blue-400 focus-visible:bg-blue-50/90 dark:hover:border-blue-500/50 dark:hover:bg-slate-800/90 dark:focus-visible:border-blue-500/60 dark:focus-visible:bg-slate-800/90 active:scale-[0.98] [@media(prefers-reduced-transparency:reduce)]:bg-white dark:[@media(prefers-reduced-transparency:reduce)]:bg-slate-900 [@media(prefers-reduced-transparency:reduce)]:backdrop-blur-none`;
// Bubbles rise from the box above the caret, nearest first; they leave together. Transitions
// (not keyframes), so focusing in and out quickly retargets instead of restarting.
const ASK_BUBBLE_MOTION =
  "origin-bottom-left opacity-0 scale-95 translate-y-2 transition-[opacity,scale,translate,background-color,border-color] duration-150 ease-[cubic-bezier(0.23,1,0.32,1)] group-data-[open]/bubbles:opacity-100 group-data-[open]/bubbles:scale-100 group-data-[open]/bubbles:translate-y-0 group-data-[open]/bubbles:duration-200 group-data-[open]/bubbles:delay-(--bubble-delay) motion-reduce:scale-100 motion-reduce:translate-y-0 motion-reduce:delay-0!";
const BUBBLE_STAGGER_MS = 40;
// A white veil around one bubble — no blur, just a fade: strongest at the
// bubble's edge, gone 12px out (two linear masks intersected, so the fade
// follows the pill's outline). Text behind dissolves toward the bubble
// instead of being cut by it; neighbouring veils simply merge.
const ASK_BUBBLE_HALO_CLASS =
  "pointer-events-none absolute -inset-3 rounded-full bg-white/90 dark:bg-slate-950/85 [mask-image:linear-gradient(to_right,transparent,black_12px,black_calc(100%-12px),transparent),linear-gradient(to_bottom,transparent,black_12px,black_calc(100%-12px),transparent)] [mask-composite:intersect]";

/** Solid four-point star (✦), with deep enough waists that it can't read as a "+" at button size. The one mark for suggested questions, everywhere. */
export const SuggestStarIcon = ({ className = "w-[18px] h-[18px]" }: { className?: string }) => (
  <svg aria-hidden viewBox="0 0 24 24" className={className} fill="currentColor">
    <path d="M12 1.5c.7 6 4.5 9.8 10.5 10.5-6 .7-9.8 4.5-10.5 10.5-.7-6-4.5-9.8-10.5-10.5C7.5 11.3 11.3 7.5 12 1.5Z" />
  </svg>
);

export const AskMicIcon = () => <Mic className="w-4 h-4" strokeWidth={1.75} />;
export const AskStopIcon = () => <Square className="w-3.5 h-3.5 fill-current" strokeWidth={0} />;
export const AskSendIcon = () => <ArrowUp className="w-4 h-4" strokeWidth={2.25} />;

export type AskScope = { key: string; label: string; onRemove?: () => void };

const BAR_W = 3;
const BAR_GAP = 2;
const SAMPLE_MS = 70;

/**
 * Live voice-input feedback in place of the text line: while recording, a
 * waveform of the mic level scrolling right to left (newest at the right,
 * next to the stop button) with the elapsed time; once stopped, while the
 * clip is transcribed, "Transcribing…". Fills its (relative) parent and
 * covers the disabled text line underneath.
 */
export function VoiceWaveform() {
  const mic = useSyncExternalStore(micStore.subscribe, micStore.get, () => null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [elapsed, setElapsed] = useState(0);
  const recording = mic?.phase === "recording" ? mic : null;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!recording || !canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const { analyser, startedAt } = recording;
    const samples = analyser ? new Uint8Array(analyser.fftSize) : null;
    let levels: number[] = [];
    let lastSample = 0;
    let frame = 0;
    const draw = (now: number) => {
      const dpr = window.devicePixelRatio || 1;
      const w = canvas.clientWidth;
      const h = canvas.clientHeight;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      const count = Math.max(1, Math.floor((w + BAR_GAP) / (BAR_W + BAR_GAP)));
      if (now - lastSample >= SAMPLE_MS) {
        lastSample = now;
        let level = 0;
        if (analyser && samples) {
          analyser.getByteTimeDomainData(samples);
          let sum = 0;
          for (const v of samples) sum += ((v - 128) / 128) ** 2;
          // RMS, lifted so ordinary speech fills most of the height.
          level = Math.min(1, Math.sqrt(sum / samples.length) * 4);
        }
        levels = [...levels, level].slice(-count);
        setElapsed(Math.floor((now - startedAt) / 1000));
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.fillStyle = getComputedStyle(canvas).color;
      const offset = w - levels.length * (BAR_W + BAR_GAP) + BAR_GAP;
      levels.forEach((level, i) => {
        const barH = Math.max(2, level * h);
        const x = offset + i * (BAR_W + BAR_GAP);
        ctx.beginPath();
        ctx.roundRect(x, (h - barH) / 2, BAR_W, barH, BAR_W / 2);
        ctx.fill();
      });
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [recording]);

  if (!mic) return null;
  return (
    <div aria-live="polite" className="absolute inset-0 flex items-center gap-3 bg-white dark:bg-slate-900 px-2">
      {recording ? (
        <>
          <span className="sr-only">Recording</span>
          {/* Leading dots carry the baseline before any level arrives. */}
          <canvas ref={canvasRef} aria-hidden className="h-7 flex-1 min-w-0 text-slate-700 dark:text-slate-200 [background:radial-gradient(circle,rgb(148_163_184/0.5)_1px,transparent_1.5px)_right_center/5px_5px_repeat-x]" />
          <span className="shrink-0 text-[13px] tabular-nums text-slate-500 dark:text-slate-400">
            {Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, "0")}
          </span>
        </>
      ) : (
        <span className="text-[15px] text-slate-500 dark:text-slate-400 motion-safe:animate-pulse">Transcribing…</span>
      )}
    </div>
  );
}

/** "Re: …" chips above the input: what the question is about. */
export function AskScopeChips({ scope }: { scope: AskScope[] }) {
  if (!scope.length) return null;
  return (
    <div className="flex items-center gap-1.5 flex-wrap px-2 pt-1">
      {scope.map(({ key, label, onRemove }) => (
        <span
          key={key}
          className={`inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-500/10 rounded-full pl-2.5 py-1 max-w-full ${onRemove ? "pr-1.5" : "pr-2.5"}`}
        >
          <span className="truncate">Re: {label}</span>
          {onRemove && (
            <Tooltip label="Clear trial scope">
              <button
                type="button"
                aria-label="Clear trial scope"
                onClick={onRemove}
                className="shrink-0 rounded-full p-0.5 hover:bg-blue-100 dark:hover:bg-blue-500/20 transition-colors"
              >
                <span className="block w-3 h-3 leading-none text-center text-sm">×</span>
              </button>
            </Tooltip>
          )}
        </span>
      ))}
    </div>
  );
}

/**
 * Follow-up suggestions for an ask box outside Chat, where there's no reply
 * to hang them under: bubbles above the box, shown when the empty box takes
 * focus — the moment someone is about to ask — and gone at the first
 * keystroke. Picking one sends it. They never take focus from the box
 * (pointer picks keep it there; ↑ from the empty box walks into them).
 */
function AskSuggestionBubbles({ id, open, suggestions, onPick, onLeave }: {
  id: string;
  open: boolean;
  suggestions: string[];
  onPick: (suggestion: string) => void;
  /** Back to the box (↓ past the nearest bubble, or Escape, which also closes). */
  onLeave: (close: boolean) => void;
}) {
  const step = (e: KeyboardEvent<HTMLButtonElement>, delta: -1 | 1) => {
    const bubbles = Array.from(e.currentTarget.closest("[role=group]")?.querySelectorAll("button") ?? []);
    const next = bubbles[bubbles.indexOf(e.currentTarget) + delta];
    if (next) next.focus();
    else if (delta === 1) onLeave(false);
  };
  return (
    <div
      id={id}
      role="group"
      aria-label="Suggested questions"
      inert={!open}
      data-open={open ? "" : undefined}
      className="group/bubbles pointer-events-none absolute bottom-full left-0 z-10 mb-4 w-full"
    >
      {/* `w-fit` + stretch: the column is as wide as the longest bubble and every bubble matches it. */}
      <div className="flex w-fit max-w-full flex-col items-stretch gap-2">
      {suggestions.map((suggestion, i) => (
        // Each bubble carries its own fading veil, so list text right
        // around it dissolves rather than running into the bubble's edge.
        // Bubble and veil move together.
        // (Animated side by side, not via a shared fading parent: a parent
        // below full opacity would cut the bubble's own blur off from the page.)
        <div
          key={suggestion}
          style={{ "--bubble-delay": `${(suggestions.length - 1 - i) * BUBBLE_STAGGER_MS}ms` } as CSSProperties}
          className="relative"
        >
          {/* Veils under every bubble (z-0 vs z-10), so a neighbour's veil never washes over a bubble. */}
          <span aria-hidden className={`z-0 ${ASK_BUBBLE_HALO_CLASS} ${ASK_BUBBLE_MOTION}`} />
          <button
            type="button"
            // Keep the caret (and the phone keyboard) in the box.
            onPointerDown={(e) => e.preventDefault()}
            onClick={() => onPick(suggestion)}
            onKeyDown={(e) => {
              if (e.key === "ArrowUp" || e.key === "ArrowDown") {
                e.preventDefault();
                step(e, e.key === "ArrowUp" ? -1 : 1);
              } else if (e.key === "Escape") {
                e.stopPropagation();
                onLeave(true);
              }
            }}
            className={`relative z-10 w-full ${ASK_BUBBLE_CLASS} ${ASK_BUBBLE_MOTION} group-data-[open]/bubbles:pointer-events-auto`}
          >
            <SuggestStarIcon className="mt-[3px] h-3.5 w-3.5 shrink-0 text-blue-500 dark:text-blue-400" />
            <span>{suggestion}</span>
          </button>
        </div>
      ))}
      </div>
    </div>
  );
}

function useCoarsePointer(): boolean {
  // False on the server and first render (no hydration mismatch), then the real value.
  const [coarse, setCoarse] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(pointer: coarse)");
    setCoarse(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setCoarse(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return coarse;
}

/** Set on an ask box before focusing it from code (e.g. after pinning a trial): the box takes the caret without offering suggestions. */
export const QUIET_FOCUS_ATTR = "quietFocus";

/** The runtime's dictation adapter (browser speech or Whisper, per settings), shared with the standalone inputs. */
export const DictationAdapterContext = createContext<DictationAdapter | undefined>(undefined);

// One standalone dictation session at a time; starting another cancels it.
// Also tells the Chat composer's error line which errors aren't its own.
const voice = { owner: null as string | null, cancel: null as (() => void) | null, ownedUntil: 0 };
const VOICE_ERROR_GRACE_MS = 10_000;
/** True while (or shortly after) a standalone input was dictating, so its errors belong to it. */
export const standaloneOwnsVoice = () => voice.owner !== null && performance.now() < voice.ownedUntil;

function useStandaloneDictation(id: string, onFinal: (text: string) => void) {
  const adapter = useContext(DictationAdapterContext);
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const onFinalRef = useRef(onFinal);
  onFinalRef.current = onFinal;
  const sessionRef = useRef<{ session: DictationAdapter.Session; finish: () => void } | null>(null);

  const start = useCallback(() => {
    if (!adapter || sessionRef.current) return;
    voice.cancel?.();
    const session = adapter.listen();
    const unsubscribe = session.onSpeech((r) => {
      if (r.isFinal === false) return setInterim(r.transcript);
      setInterim("");
      const text = r.transcript.trim();
      if (text) onFinalRef.current(text);
    });
    // Adapters signal the end only through `status` (the runtime polls it too).
    const poll = setInterval(() => session.status.type === "ended" && finish(), 120);
    const finish = () => {
      clearInterval(poll);
      unsubscribe();
      if (sessionRef.current?.session !== session) return;
      sessionRef.current = null;
      setListening(false);
      setInterim("");
      voice.ownedUntil = performance.now() + VOICE_ERROR_GRACE_MS;
      if (voice.owner === id) voice.cancel = null;
    };
    sessionRef.current = { session, finish };
    voice.owner = id;
    voice.ownedUntil = Infinity;
    voice.cancel = () => {
      session.cancel();
      finish();
    };
    setListening(true);
  }, [adapter, id]);

  const stop = useCallback(() => {
    void sessionRef.current?.session.stop();
  }, []);
  const cancel = useCallback(() => {
    const s = sessionRef.current;
    if (!s) return;
    s.session.cancel();
    s.finish();
  }, []);
  useEffect(() => cancel, [cancel]);

  return {
    supported: !!adapter,
    listening,
    interim,
    // Whisper transcribes after stop, so its text can't be edited mid-session.
    inputDisabled: listening && !!adapter?.disableInputDuringDictation,
    start,
    stop,
    cancel,
  };
}

/** Short, user-facing dictation errors (mic blocked, nothing heard…) — only for the input that was dictating. */
export function VoiceInputError({ accept }: { accept: () => boolean }) {
  const [message, setMessage] = useState<string | null>(null);
  const acceptRef = useRef(accept);
  acceptRef.current = accept;
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onError = (e: Event) => {
      if (!acceptRef.current()) return;
      setMessage((e as CustomEvent<string>).detail);
      clearTimeout(timer);
      timer = setTimeout(() => setMessage(null), 5000);
    };
    window.addEventListener(VOICE_INPUT_ERROR_EVENT, onError);
    return () => {
      window.removeEventListener(VOICE_INPUT_ERROR_EVENT, onError);
      clearTimeout(timer);
    };
  }, []);
  return message ? <p role="alert" className="px-2 text-[13px] text-red-600 dark:text-red-400">{message}</p> : null;
}

/**
 * The ask box outside Chat (trial details, Trials list): same look and
 * controls as the Chat composer — scope chips, dictation, send, and Stop
 * while an answer streams — with its own draft. Chat isn't on screen here,
 * so the box also carries its state: the "working on it" outline and
 * "replying" placeholder while an answer streams, a "new reply" placeholder
 * once one is waiting, and the reply's follow-up suggestions (bubbles on
 * focus; on touch, a sparkle in the idle Send slot also marks and toggles
 * them). Blurs
 * after sending so the keyboard drops before the caller moves on (e.g.
 * switches to Chat).
 */
export function StandaloneAskInput({
  placeholder,
  ariaLabel,
  scope = [],
  draftRef,
  suggestions = [],
  unread,
  onSend,
}: {
  placeholder: string;
  ariaLabel: string;
  scope?: AskScope[];
  /** Follow-ups offered while the box is empty (see AskSuggestionBubbles). */
  suggestions?: string[];
  /** A reply finished in Chat that the user hasn't seen. */
  unread?: boolean;
  /** Keeps the draft outside this input so it survives a remount, or can be handed to the Chat composer. */
  draftRef?: MutableRefObject<string>;
  onSend: (question: string) => void;
}) {
  const aui = useAui();
  const running = useAuiState((s) => s.thread.isRunning);
  const id = useId();
  const [draft, setDraftState] = useState(() => draftRef?.current ?? "");
  const setDraft = (update: string | ((d: string) => string)) =>
    setDraftState((d) => {
      const next = typeof update === "function" ? update(d) : update;
      if (draftRef) draftRef.current = next;
      return next;
    });
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const formRef = useRef<HTMLFormElement>(null);
  const dictation = useStandaloneDictation(id, (text) => setDraft((d) => (d.trim() ? `${d.trimEnd()} ${text}` : text)));
  const question = draft.trim();
  const [suggestWanted, setSuggestWanted] = useState(false);
  const canSuggest = suggestions.length > 0 && !question && !running && !dictation.listening;
  // Touch keeps a sparkle in the Send slot (a way to see them without raising
  // the keyboard); with a pointer, focusing the box is enough and Send stays put.
  const touch = useCoarsePointer();
  const suggestOpen = canSuggest && suggestWanted;
  const bubblesId = `${id}-suggestions`;
  // The sparkle can open them without the box having focus: close on a press anywhere else.
  useEffect(() => {
    if (!suggestOpen) return;
    const onPress = (e: PointerEvent) => {
      if (!formRef.current?.contains(e.target as Node)) setSuggestWanted(false);
    };
    document.addEventListener("pointerdown", onPress);
    return () => document.removeEventListener("pointerdown", onPress);
  }, [suggestOpen]);

  // Grow with the text up to max-h-40, like the composer. Empty stays one
  // line: a long placeholder must not wrap the box taller.
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    if (draft) el.style.height = `${el.scrollHeight}px`;
  }, [draft]);

  const submit = (text: string) => {
    if (!text || running) return;
    dictation.cancel();
    // Sending may unmount this input (Chat docks beside Trials) before the state update lands.
    if (draftRef) draftRef.current = "";
    onSend(text);
    setDraft("");
    setSuggestWanted(false);
    inputRef.current?.blur();
  };
  const send = () => submit(question);

  return (
    <form
      ref={formRef}
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setSuggestWanted(false);
      }}
      className={`${ASK_PILL_CLASS} @container`}
    >
      <ThinkingRing active={running} />
      {suggestions.length > 0 && (
        <AskSuggestionBubbles
          id={bubblesId}
          open={suggestOpen}
          suggestions={suggestions}
          onPick={submit}
          onLeave={(close) => {
            if (close) setSuggestWanted(false);
            const input = inputRef.current;
            if (!input) return;
            input.dataset[QUIET_FOCUS_ATTR] = "1";
            input.focus();
          }}
        />
      )}
      <AskScopeChips scope={scope} />
      {dictation.interim && <p className={ASK_TRANSCRIPT_CLASS}>{dictation.interim}</p>}
      <VoiceInputError accept={() => voice.owner === id && standaloneOwnsVoice()} />
      <div className="flex items-end gap-1.5">
        <div className="relative flex flex-1 min-w-0">
        <textarea
          ref={inputRef}
          rows={1}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onFocus={(e) => {
            // Focus set from code only places the caret (see QUIET_FOCUS_ATTR).
            if (e.currentTarget.dataset[QUIET_FOCUS_ATTR]) delete e.currentTarget.dataset[QUIET_FOCUS_ATTR];
            else setSuggestWanted(true);
          }}
          // Pressing the box again brings them back after Escape / the sparkle closed them.
          onClick={() => setSuggestWanted(true)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              send();
            } else if (suggestOpen && e.key === "ArrowUp") {
              e.preventDefault();
              const bubbles = document.getElementById(bubblesId)?.querySelectorAll("button");
              bubbles?.[bubbles.length - 1]?.focus();
            } else if (suggestOpen && e.key === "Escape") {
              e.stopPropagation();
              setSuggestWanted(false);
            }
          }}
          disabled={dictation.inputDisabled}
          aria-label={ariaLabel}
          // Chat is out of view here, so the box says what it's doing.
          placeholder={running ? "TrialChat is replying…" : unread ? "New reply — open chat to read it" : placeholder}
          enterKeyHint="send"
          className={`${ASK_TEXTAREA_CLASS} ${draft ? "" : "overflow-hidden whitespace-nowrap text-ellipsis"} ${
            running || unread ? "placeholder:text-blue-600! dark:placeholder:text-blue-400!" : ""
          }`}
        />
        {dictation.listening && <VoiceWaveform />}
        </div>
        {dictation.supported &&
          (dictation.listening ? (
            <Tooltip label="Stop voice input">
              <button type="button" onClick={dictation.stop} aria-label="Stop voice input" className={ASK_MIC_STOP_CLASS}>
                <AskStopIcon />
              </button>
            </Tooltip>
          ) : (
            <Tooltip label="Start voice input">
              <button type="button" onClick={dictation.start} aria-label="Start voice input" className={ASK_MIC_CLASS}>
                <AskMicIcon />
              </button>
            </Tooltip>
          ))}
        {running ? (
          <button type="button" onClick={() => aui.thread.cancelRun()} aria-label="Stop generating" className={ASK_CANCEL_CLASS}>
            <AskStopIcon />
          </button>
        ) : canSuggest && touch ? (
          <button
            type="button"
            aria-label="Suggested questions"
            aria-expanded={suggestOpen}
            aria-controls={bubblesId}
            title="Suggested questions"
            onPointerDown={(e) => e.preventDefault()}
            onClick={() => setSuggestWanted((wanted) => !wanted)}
            className={ASK_SUGGEST_CLASS}
          >
            <SuggestStarIcon />
          </button>
        ) : (
          <button type="submit" disabled={!question} aria-label="Send question" className={ASK_SEND_CLASS}>
            <AskSendIcon />
          </button>
        )}
      </div>
    </form>
  );
}

/**
 * Bottom bar that floats over a scrolling area: a frosted band whose top
 * edge fades out (instead of a hairline), so content scrolls under it —
 * the bottom half of the panels' edge rule (the top edge is a hairline that
 * only shows once content scrolls under it; see `scrollEdgeBorder`). It
 * publishes its height as `--dock-h` on the nearest `[data-dock-host]`
 * (else its parent); scroll areas and toasts inside pad/offset by it.
 * `above` floats just over the band (e.g. toasts). `insetClass` sets its
 * horizontal extent, e.g. a negative inset to reach the pane edges from
 * inside padded content.
 */
export function GlassDock({ children, above, insetClass = "inset-x-0" }: { children: ReactNode; above?: ReactNode; insetClass?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    const host = el?.parentElement?.closest<HTMLElement>("[data-dock-host]") ?? el?.parentElement;
    if (!el || !host) return;
    const publish = () => host.style.setProperty("--dock-h", `${el.offsetHeight}px`);
    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(el);
    return () => {
      observer.disconnect();
      host.style.removeProperty("--dock-h");
    };
  }, []);
  return (
    <div ref={ref} className={`absolute bottom-0 z-20 ${insetClass}`}>
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 bg-(--glass-tint) backdrop-blur-xl backdrop-saturate-150 [mask-image:linear-gradient(to_bottom,transparent,black_1.25rem)] [@media(prefers-reduced-transparency:reduce)]:bg-(--glass-solid) [@media(prefers-reduced-transparency:reduce)]:backdrop-blur-none"
      />
      {above && <div className="pointer-events-none absolute inset-x-0 bottom-full flex justify-center px-4 pb-1">{above}</div>}
      <div className="relative">{children}</div>
    </div>
  );
}
