"use client";

import { useEffect, useRef, useState, type CSSProperties } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Check,
  CirclePause,
  EyeOff,
  LoaderCircle,
  MessageSquareText,
  Mic,
  MicOff,
  Monitor,
  ShieldCheck,
  type LucideIcon,
} from "lucide-react";
import { useAudioLevel } from "@acadia/recorder-react";
import { CONSENT_POINTS, CONSENT_VERSION, type ConsentPointId } from "@/lib/recordings/consent";
import { MAX_LABEL_LENGTH } from "@/lib/recordings/limits";
import { UT_SESSION_EVENT, readUtSession, writeUtSession } from "@/components/user-testing/utSession";

type MicState = "untested" | "requesting" | "ok" | "denied" | "skipped";

const ICONS: Record<ConsentPointId, LucideIcon> = {
  records: Monitor,
  messages: MessageSquareText,
  excluded: EyeOff,
  access: ShieldCheck,
  control: CirclePause,
};

/** First-visit page: a short staggered fade-up adds polish; disabled for reduced motion. */
const ENTER =
  "animate-in fade-in slide-in-from-bottom-2 duration-500 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:animate-none";
const stagger = (i: number) =>
  ({ "--tw-animation-delay": `${i * 60}ms`, "--tw-animation-fill-mode": "both" }) as CSSProperties;

const CARD =
  "rounded-2xl border border-slate-200/80 bg-white/80 shadow-sm shadow-slate-200/40 backdrop-blur-sm dark:border-white/10 dark:bg-white/[0.03] dark:shadow-none";

/** Relative bar heights, so the meter reads as a voice waveform rather than a progress bar. */
const BAR_WEIGHTS = [0.45, 0.75, 1, 0.85, 1, 0.7, 0.5];

function LevelBars({ level }: { level: number }) {
  return (
    <div className="flex h-8 items-center gap-1" aria-hidden>
      {BAR_WEIGHTS.map((w, i) => (
        <span
          key={i}
          className="h-full w-1.5 rounded-full bg-emerald-500 transition-transform duration-75 ease-out dark:bg-emerald-400"
          style={{ transform: `scaleY(${Math.max(0.15, Math.min(1, level * 1.6 * w))})` }}
        />
      ))}
    </div>
  );
}

function StatusChip({ tone, children }: { tone: "neutral" | "ok" | "warn"; children: React.ReactNode }) {
  const tones = {
    neutral: "bg-slate-100 text-slate-600 dark:bg-white/5 dark:text-slate-300",
    ok: "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300",
    warn: "bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-300",
  };
  return <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${tones[tone]}`}>{children}</span>;
}

export default function UtConsent({
  token,
  participant,
  startPath,
}: {
  token: string;
  participant: string;
  startPath: string;
}) {
  const router = useRouter();
  const [agreed, setAgreed] = useState(false);
  const [label, setLabel] = useState("");
  const [mic, setMic] = useState<MicState>("untested");
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [existing, setExisting] = useState(false);
  const level = useAudioLevel(stream);
  const streamRef = useRef<MediaStream | null>(null);
  streamRef.current = stream;

  useEffect(() => {
    setExisting(!!readUtSession());
    return () => streamRef.current?.getTracks().forEach((t) => t.stop());
  }, []);

  async function testMic() {
    setMic("requesting");
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: true });
      setStream(s);
      setMic("ok");
    } catch {
      setMic("denied");
    }
  }

  function skipMic() {
    stream?.getTracks().forEach((t) => t.stop());
    setStream(null);
    setMic("skipped");
  }

  async function start() {
    setStarting(true);
    setError(null);
    try {
      const res = await fetch("/api/recordings", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ invite: token, startUrl: startPath, consentVersion: CONSENT_VERSION, label }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);

      writeUtSession({
        id: data.id,
        uploadToken: data.uploadToken,
        participant,
        startedAt: Date.now(),
        nextSegment: 0,
        paused: false,
        audio: mic === "ok",
        counts: {},
      });
      // Release the test stream; the recorder opens its own (no new prompt once granted).
      stream?.getTracks().forEach((t) => t.stop());
      setStream(null);
      window.dispatchEvent(new Event(UT_SESSION_EVENT));
      router.push(startPath);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setStarting(false);
    }
  }

  const micReady = mic === "ok" || mic === "skipped";
  const canStart = agreed && micReady && !starting;
  const hint = !micReady
    ? "Check your microphone — or continue without one — to start."
    : !agreed
      ? "Tick the box above to start."
      : "Recording starts on the next page. You can pause or end it anytime.";

  return (
    <div className="space-y-5">
      <header className={ENTER} style={stagger(0)}>
        <p className="text-sm font-medium text-slate-500 dark:text-slate-400">Hi {participant},</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight text-balance">Help us improve TrialChat</h1>
        <p className="mt-3 text-[15px] leading-relaxed text-slate-600 text-pretty dark:text-slate-300">
          Thanks for taking part. The session happens right here in your browser while you use TrialChat and
          think aloud. Here&apos;s exactly what is recorded.
        </p>
      </header>

      {existing && (
        <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          A session is already running in this tab. Starting again will begin a new recording.
        </p>
      )}

      <ul className={`${CARD} ${ENTER} divide-y divide-slate-100 dark:divide-white/5`} style={stagger(1)}>
        {CONSENT_POINTS.map((p) => {
          const Icon = ICONS[p.id];
          const important = p.id === "messages";
          return (
            <li key={p.id} className="flex gap-4 p-4 sm:p-5">
              <div
                className={`flex size-9 shrink-0 items-center justify-center rounded-xl ${
                  important
                    ? "bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:text-amber-300"
                    : "bg-slate-100 text-slate-500 dark:bg-white/5 dark:text-slate-400"
                }`}
              >
                <Icon className="size-[18px]" strokeWidth={1.75} aria-hidden />
              </div>
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                  {p.title}
                  {important && (
                    <span className="rounded-full bg-amber-100 px-1.5 py-px text-[11px] font-medium text-amber-800 dark:bg-amber-500/15 dark:text-amber-200">
                      Important
                    </span>
                  )}
                </p>
                <p className="mt-1 text-sm leading-relaxed text-slate-600 text-pretty dark:text-slate-400">{p.body}</p>
              </div>
            </li>
          );
        })}
      </ul>

      <section className={`${CARD} ${ENTER} p-4 sm:p-5`} style={stagger(2)} aria-live="polite">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm font-semibold">Microphone</p>
          {mic === "ok" && (
            <StatusChip tone="ok">
              <span className="inline-flex items-center gap-1">
                <Check className="size-3" strokeWidth={2.5} aria-hidden /> Ready
              </span>
            </StatusChip>
          )}
          {mic === "denied" && <StatusChip tone="warn">Blocked</StatusChip>}
          {mic === "skipped" && <StatusChip tone="neutral">Off</StatusChip>}
        </div>

        {mic === "untested" && (
          <div className="mt-3 space-y-3">
            <p className="text-sm text-slate-600 dark:text-slate-400">
              We&apos;d love to hear your thoughts as you go. Your browser will ask for permission.
            </p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <button
                onClick={() => void testMic()}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium shadow-sm transition-[transform,background-color] duration-150 ease-out hover:bg-slate-50 active:scale-[0.97] dark:border-white/10 dark:bg-white/5 dark:hover:bg-white/10"
              >
                <Mic className="size-4" strokeWidth={1.75} aria-hidden />
                Test my microphone
              </button>
              <button onClick={skipMic} className="text-sm text-slate-500 underline-offset-4 hover:underline dark:text-slate-400">
                Continue without a microphone
              </button>
            </div>
          </div>
        )}

        {mic === "requesting" && (
          <p className="mt-3 flex items-center gap-2 text-sm text-slate-600 dark:text-slate-400">
            <LoaderCircle className="size-4 animate-spin" aria-hidden />
            Allow microphone access in your browser…
          </p>
        )}

        {mic === "ok" && (
          <div className="mt-3 flex items-center gap-4">
            <LevelBars level={level} />
            <p className="text-sm text-slate-600 dark:text-slate-400">Say something — the bars should move.</p>
          </div>
        )}

        {mic === "denied" && (
          <div className="mt-3 flex gap-3">
            <MicOff className="mt-0.5 size-4 shrink-0 text-red-500" strokeWidth={1.75} aria-hidden />
            <div className="space-y-2 text-sm">
              <p className="text-slate-600 dark:text-slate-400">
                Microphone access was blocked. Allow it in your browser&apos;s site settings, then try again.
              </p>
              <div className="flex flex-wrap gap-x-4 gap-y-1">
                <button onClick={() => void testMic()} className="font-medium text-blue-600 hover:underline dark:text-blue-400">
                  Try again
                </button>
                <button onClick={skipMic} className="text-slate-500 hover:underline dark:text-slate-400">
                  Continue without a microphone
                </button>
              </div>
            </div>
          </div>
        )}

        {mic === "skipped" && (
          <p className="mt-3 text-sm text-slate-600 dark:text-slate-400">
            Only screen activity will be recorded.{" "}
            <button onClick={() => void testMic()} className="font-medium text-blue-600 hover:underline dark:text-blue-400">
              Use my microphone
            </button>
          </p>
        )}
      </section>

      <section className={`${CARD} ${ENTER} p-4 sm:p-5`} style={stagger(3)}>
        <label htmlFor="ut-label" className="flex items-baseline justify-between gap-3">
          <span className="text-sm font-semibold">Your label</span>
          <span className="text-xs text-slate-400 dark:text-slate-500">Optional</span>
        </label>
        <p id="ut-label-hint" className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Helps the research team tell sessions apart. Use the ID they gave you or a nickname — not your full name.
        </p>
        <input
          id="ut-label"
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          maxLength={MAX_LABEL_LENGTH}
          autoComplete="off"
          spellCheck={false}
          placeholder="e.g. P07 or Sunny"
          aria-describedby="ut-label-hint"
          className="mt-3 h-10 w-full rounded-xl border border-slate-200 bg-white px-3.5 text-base text-slate-900 shadow-sm transition-[border-color,box-shadow] duration-150 placeholder:text-slate-400 focus:border-blue-400 focus:outline-none focus:ring-2 focus:ring-blue-500/20 sm:text-sm dark:border-white/10 dark:bg-white/5 dark:text-slate-100 dark:placeholder:text-slate-500"
        />
      </section>

      <label
        className={`${CARD} ${ENTER} flex cursor-pointer items-start gap-3 p-4 transition-[border-color,box-shadow] duration-200 sm:p-5 ${
          agreed ? "border-blue-300 ring-2 ring-blue-500/15 dark:border-blue-400/40" : ""
        }`}
        style={stagger(4)}
      >
        <input type="checkbox" className="peer sr-only" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
        <span
          aria-hidden
          className={`mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-md border transition-colors duration-150 peer-focus-visible:ring-2 peer-focus-visible:ring-blue-500/50 ${
            agreed
              ? "border-blue-600 bg-blue-600 text-white dark:border-blue-500 dark:bg-blue-500"
              : "border-slate-300 bg-white dark:border-white/20 dark:bg-white/5"
          }`}
        >
          <Check className={`size-3.5 transition-opacity duration-150 ${agreed ? "opacity-100" : "opacity-0"}`} strokeWidth={3} />
        </span>
        <span className="text-sm leading-relaxed">
          I understand and agree to this session being recorded as described above.
        </span>
      </label>

      <div className={`space-y-3 pt-1 ${ENTER}`} style={stagger(5)}>
        {error && (
          <p className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300">
            Could not start: {error}
          </p>
        )}
        <button
          disabled={!canStart}
          onClick={() => void start()}
          className="group flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-slate-900 text-[15px] font-medium text-white shadow-lg shadow-slate-900/10 transition-[transform,opacity] duration-150 ease-out active:scale-[0.98] disabled:pointer-events-none disabled:opacity-40 dark:bg-white dark:text-slate-900 dark:shadow-none"
        >
          {starting ? (
            <>
              <LoaderCircle className="size-4 animate-spin" aria-hidden /> Starting…
            </>
          ) : (
            <>
              Start session
              <ArrowRight className="size-4 transition-transform duration-200 ease-out group-hover:translate-x-0.5" aria-hidden />
            </>
          )}
        </button>
        <p className="text-center text-xs text-slate-500 dark:text-slate-400">{hint}</p>
      </div>

      <p className="pt-4 text-center text-[11px] text-slate-400 dark:text-slate-500">Consent {CONSENT_VERSION}</p>
    </div>
  );
}
