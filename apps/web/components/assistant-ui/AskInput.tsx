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
  type ReactNode,
} from "react";
import { useAui, useAuiState } from "@assistant-ui/react";
import type { DictationAdapter } from "@assistant-ui/react";
import { ArrowUp, Mic, Square } from "lucide-react";
import { Tooltip } from "@/components/ui/Tooltip";
import { VOICE_INPUT_ERROR_EVENT } from "@/lib/voiceDictationAdapters";

/**
 * One ask box, three places: the Chat composer (thread.tsx, bound to the
 * runtime composer), the trial details footer and the mobile Trials list
 * dock (both `StandaloneAskInput`, local draft + send callback). They share
 * these classes so they stay pixel-identical.
 */
/** Width cap for the ask rows outside Chat (Trials list, details), centred: wide panes (tablet, fullscreen) shouldn't stretch the box. The Chat composer follows its message column instead. */
export const ASK_ROW_CLASS = "mx-auto w-full max-w-2xl";

// Text inputs are 16px on touch devices: iOS zooms the page into anything smaller on focus.
export const ASK_PILL_CLASS =
  "flex flex-col justify-center gap-1.5 min-h-14 rounded-[26px] border border-slate-200/80 dark:border-slate-700/70 bg-white dark:bg-slate-900 pl-3 pr-2.5 py-2 focus-within:border-blue-400 dark:focus-within:border-blue-500 transition-colors shadow-[0_12px_32px_-8px_rgba(30,41,59,0.12)] dark:shadow-[0_12px_32px_-8px_rgba(0,0,0,0.4)]";
export const ASK_TEXTAREA_CLASS =
  "flex-1 min-w-0 resize-none bg-transparent outline-none text-base pointer-fine:text-[15px] leading-[1.5] text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 max-h-40 px-2 py-[7px] sidebar-scrollbar disabled:cursor-not-allowed";
export const ASK_TRANSCRIPT_CLASS = "px-2 text-[13px] text-blue-500 dark:text-blue-400 italic";
export const ASK_MIC_CLASS =
  "shrink-0 flex items-center justify-center w-9 h-9 rounded-full border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-blue-600 hover:border-blue-300 dark:text-slate-500 dark:hover:text-blue-400 transition-colors disabled:opacity-30";
export const ASK_MIC_STOP_CLASS =
  "shrink-0 flex items-center justify-center w-9 h-9 rounded-full border border-blue-300 bg-blue-50 text-blue-600 dark:bg-blue-500/10 dark:border-blue-500/40 dark:text-blue-400 animate-pulse transition-colors";
export const ASK_CANCEL_CLASS =
  "shrink-0 flex items-center justify-center w-9 h-9 rounded-full bg-slate-800 text-white hover:bg-slate-700 transition-colors";
export const ASK_SEND_CLASS =
  "shrink-0 flex items-center justify-center w-9 h-9 rounded-full bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-30 disabled:hover:bg-blue-600 transition-colors";

export const AskMicIcon = () => <Mic className="w-4 h-4" strokeWidth={1.75} />;
export const AskStopIcon = () => <Square className="w-3.5 h-3.5 fill-current" strokeWidth={0} />;
export const AskSendIcon = () => <ArrowUp className="w-4 h-4" strokeWidth={2.25} />;

export type AskScope = { key: string; label: string; onRemove?: () => void };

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
 * The ask box outside Chat (trial details, mobile Trials list): same look
 * and controls as the Chat composer — scope chips, dictation, send, and
 * Stop while an answer streams — with its own draft. Blurs after sending so
 * the keyboard drops before the caller moves on (e.g. switches to Chat).
 */
export function StandaloneAskInput({
  placeholder,
  ariaLabel,
  scope = [],
  onSend,
}: {
  placeholder: string;
  ariaLabel: string;
  scope?: AskScope[];
  onSend: (question: string) => void;
}) {
  const aui = useAui();
  const running = useAuiState((s) => s.thread.isRunning);
  const id = useId();
  const [draft, setDraft] = useState("");
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const dictation = useStandaloneDictation(id, (text) => setDraft((d) => (d.trim() ? `${d.trimEnd()} ${text}` : text)));
  const question = draft.trim();

  // Grow with the text up to max-h-40, like the composer. Empty stays one
  // line: a long placeholder must not wrap the box taller.
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    if (draft) el.style.height = `${el.scrollHeight}px`;
  }, [draft]);

  const send = () => {
    if (!question || running) return;
    dictation.cancel();
    onSend(question);
    setDraft("");
    inputRef.current?.blur();
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        send();
      }}
      className={ASK_PILL_CLASS}
    >
      <AskScopeChips scope={scope} />
      {dictation.interim && <p className={ASK_TRANSCRIPT_CLASS}>{dictation.interim}</p>}
      <VoiceInputError accept={() => voice.owner === id && standaloneOwnsVoice()} />
      <div className="flex items-end gap-1.5">
        <textarea
          ref={inputRef}
          rows={1}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              send();
            }
          }}
          disabled={dictation.inputDisabled}
          aria-label={ariaLabel}
          placeholder={placeholder}
          enterKeyHint="send"
          className={`${ASK_TEXTAREA_CLASS} ${draft ? "" : "overflow-hidden whitespace-nowrap text-ellipsis"}`}
        />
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
