"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ArrowRight, BookOpen, MapPin, Play, X, type LucideIcon } from "lucide-react";

export type LandingVariant = "a" | "b" | "c";

/*
 * Entry points, by priority: finding a trial is the main job, learning about
 * Alzheimer's is secondary, and "how TrialChat works" is a short video that
 * opens in place (no navigation).
 */
export type Cta = { href: string; Icon: LucideIcon; question: string; action: string; reply: string };

export const FIND: Cta = {
  href: "/chat?skip_intake=1&open_match=1",
  Icon: MapPin,
  question: "Ready to start finding Alzheimer\u2019s disease clinical trial opportunities?",
  action: "Find a clinical trial near you",
  reply: "Help me find a clinical trial near me.",
};

export const LEARN: Cta = {
  href: "/chat?skip_intake=0&open_match=0&open_chat=1",
  Icon: BookOpen,
  question: "Interested in learning more about Alzheimer\u2019s disease and related dementias?",
  action: "Learn about Alzheimer\u2019s disease",
  reply: "I\u2019d like to learn about Alzheimer\u2019s disease.",
};

export const VIDEO_LABEL = "Watch how TrialChat works";
export const VIDEO_BUTTON_LABEL = "Learn more about using TrialChat";
export const VIDEO_QUESTION = "New to TrialChat?";
export const VIDEO_REPLY = "How does TrialChat work?";
const VIDEO_SRC = process.env.NEXT_PUBLIC_TRIALCHAT_INTRO_VIDEO_URL;

type Props = { isLight: boolean };

const fade = (delay: number) => ({ className: "animate-custom-fade-in-up", style: { animationDelay: `${delay}s` } });

/* ── Video ── */

function youtubeEmbed(src: string) {
  const m = src.match(/(?:youtube\.com\/(?:watch\?v=|embed\/)|youtu\.be\/)([\w-]{6,})/);
  return m ? `https://www.youtube-nocookie.com/embed/${m[1]}?autoplay=1&rel=0` : null;
}

function VideoModal({ onClose }: { onClose: () => void }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      prev?.focus();
    };
  }, [onClose]);

  const embed = VIDEO_SRC ? youtubeEmbed(VIDEO_SRC) : null;
  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4 md:p-10 animate-modal-backdrop-in"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div role="dialog" aria-modal="true" aria-label={VIDEO_LABEL} className="relative w-full max-w-4xl animate-modal-card-in">
        <button
          ref={closeRef}
          type="button"
          onClick={onClose}
          aria-label="Close video"
          className="absolute -top-14 right-0 flex h-11 w-11 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
        >
          <X className="h-6 w-6" />
        </button>
        <div className="aspect-video w-full overflow-hidden rounded-2xl bg-slate-900 shadow-2xl ring-1 ring-white/10">
          {embed ? (
            <iframe src={embed} title={VIDEO_LABEL} allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen className="h-full w-full" />
          ) : VIDEO_SRC ? (
            <video src={VIDEO_SRC} controls autoPlay className="h-full w-full" />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center gap-4 text-slate-300">
              <span className="flex h-20 w-20 items-center justify-center rounded-full bg-white/10">
                <Play className="ml-1 h-9 w-9" />
              </span>
              <p className="text-xl font-medium">Video coming soon</p>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}

/** State + modal for the intro video; render `modal` anywhere in the tree. */
export function useIntroVideo() {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  return { openVideo: () => setOpen(true), modal: open ? <VideoModal onClose={close} /> : null };
}

/** Tertiary entry: a play-icon text link. */
export function WatchVideoLink({ isLight, onClick, className = "" }: Props & { onClick: () => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`group inline-flex items-center gap-3 rounded-full py-1 pr-2 text-left text-lg font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${
        isLight ? "text-slate-700 hover:text-slate-900" : "text-slate-300 hover:text-white"
      } ${className}`}
    >
      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ring-1 transition-colors ${isLight ? "bg-white/80 ring-slate-200 text-blue-600 group-hover:bg-white" : "bg-white/10 ring-white/15 text-blue-300 group-hover:bg-white/15"}`}>
        <Play className="ml-0.5 h-4 w-4 fill-current" />
      </span>
      <span className="underline decoration-current/30 underline-offset-4 group-hover:decoration-current">{VIDEO_LABEL}</span>
      <span className={`text-sm ${isLight ? "text-slate-500" : "text-slate-400"}`}>1 min</span>
    </button>
  );
}

/* ── Shared pieces, lifted from the current landing + in-app chat ── */

export function Badge({ isLight }: Props) {
  const f = fade(0.1);
  return (
    <div
      className={`${f.className} inline-flex items-center gap-2 px-3 py-1 rounded-full border text-xs font-semibold tracking-wider uppercase w-fit ${
        isLight ? "bg-blue-50 border-blue-200 text-blue-600" : "bg-blue-500/10 border-blue-400/20 text-blue-200"
      }`}
      style={f.style}
    >
      <i className="ph ph-brain text-lg" aria-hidden="true" />
      Alzheimer&apos;s disease Clinical Navigator
    </div>
  );
}

function Wordmark({ isLight, className = "" }: Props & { className?: string }) {
  const f = fade(0.2);
  return (
    <p
      aria-hidden="true"
      className={`${f.className} leading-[0.9] tracking-tighter mix-blend-overlay opacity-90 ${isLight ? "text-slate-800" : "text-slate-100"} ${className}`}
      style={{ ...f.style, fontFamily: "sans-serif" }}
    >
      <span className="font-light">trial</span>
      <span className="font-bold">chat</span>
    </p>
  );
}

function HeadlineText({ isLight, lead = "TrialChat is" }: Props & { lead?: string }) {
  const em = `font-medium ${isLight ? "text-slate-900" : "text-white"}`;
  return (
    <>
      {lead} a personalizable, AI-powered guide to learning about <span className={em}>Alzheimer&apos;s disease</span> and finding{" "}
      <span className={em}>clinical trial opportunities</span> near you.
    </>
  );
}

/** The headline quote — the page's H1 and its largest piece of copy. */
export function Headline({ isLight, className = "" }: Props & { className?: string }) {
  const f = fade(0.3);
  return (
    <h1
      className={`${f.className} font-light tracking-tight leading-[1.25] text-[length:clamp(1.875rem,2.7vw,2.75rem)] ${isLight ? "text-slate-700" : "text-slate-300"} ${className}`}
      style={f.style}
    >
      <HeadlineText isLight={isLight} />
    </h1>
  );
}

function BrandAvatar({ isLight, size = "md" }: Props & { size?: "md" | "lg" }) {
  const box = size === "lg" ? "w-14 h-14 rounded-2xl" : "w-12 h-12 rounded-2xl";
  return (
    <span className={`relative shrink-0 flex items-center justify-center ${box} ${isLight ? "bg-gradient-to-br from-slate-200 to-white shadow-sm border border-slate-200 text-slate-700" : "bg-gradient-to-br from-slate-700 to-slate-900 border border-white/10 text-slate-100"}`}>
      <svg xmlns="http://www.w3.org/2000/svg" className={size === "lg" ? "w-7 h-7" : "w-6 h-6"} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z" />
      </svg>
      <span className={`absolute -top-1 -right-1 w-3 h-3 rounded-full blur-[2px] animate-pulse ${isLight ? "bg-blue-500" : "bg-blue-400"}`} />
    </span>
  );
}

/**
 * The headline spoken by TrialChat, laid out like the Conversation version:
 * avatar + small byline, then a glass bubble with a squared top-left corner.
 */
export function HeadlineBubble({ isLight, className = "" }: Props & { className?: string }) {
  const f = fade(0.3);
  return (
    <div className={`${f.className} flex items-start gap-4 ${className}`} style={f.style}>
      <BrandAvatar isLight={isLight} />
      <div className="flex-1 min-w-0 flex flex-col gap-2.5">
        <p className={`text-sm font-medium ${isLight ? "text-slate-500" : "text-slate-400"}`}>
          <span className="font-light">trial</span><span className="font-bold">chat</span>
        </p>
        <h1
          className={`glass-panel backdrop-blur-md rounded-[22px] rounded-tl-md px-6 py-5 font-light tracking-tight leading-[1.3] [text-wrap:pretty] text-[length:clamp(1.625rem,2.1vw,2.25rem)] ${
            isLight ? "!bg-white/75 text-slate-700" : "!bg-slate-900/70 text-slate-300"
          }`}
        >
          <HeadlineText isLight={isLight} />
        </h1>
      </div>
    </div>
  );
}

function SectionLabel({ isLight, children, className = "" }: Props & { children: ReactNode; className?: string }) {
  return (
    <p className={`text-sm font-semibold uppercase tracking-widest ${isLight ? "text-slate-500" : "text-slate-400"} ${className}`}>
      {children}
    </p>
  );
}

function IconTile({ isLight, Icon, primary }: Props & { Icon: LucideIcon; primary?: boolean }) {
  return (
    <span
      className={`shrink-0 flex items-center justify-center w-14 h-14 rounded-2xl ${
        primary
          ? "bg-gradient-to-br from-blue-600 to-sky-500 text-white shadow-md shadow-blue-500/30"
          : isLight ? "bg-white text-slate-700 ring-1 ring-slate-200" : "bg-white/10 text-slate-200 ring-1 ring-white/10"
      }`}
    >
      <Icon className="w-7 h-7" strokeWidth={1.75} />
    </span>
  );
}

/** Primary CTA: the current landing's blue shimmer border, filled. */
export function PrimaryButton({ cta, className = "", equalHeight }: { cta: Cta; className?: string; equalHeight?: boolean }) {
  return (
    <div className={`shimmer-border-btn transition-transform hover:scale-[1.02] active:scale-[0.98] shadow-lg shadow-blue-500/30 ${className}`}>
      <Link
        href={cta.href}
        className={`group relative z-[1] flex ${equalHeight ? "h-[4.25rem]" : "h-20"} items-center gap-4 rounded-[10px] bg-gradient-to-r from-blue-600 to-blue-500 px-6 text-white transition-colors hover:from-blue-700 hover:to-blue-600 focus:outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-inset`}
      >
        <MapPin className="h-7 w-7 shrink-0" strokeWidth={1.75} />
        <span className="flex-1 text-xl font-semibold leading-snug">{cta.action}</span>
        <ArrowRight className="h-6 w-6 shrink-0 transition-transform group-hover:translate-x-1" strokeWidth={2} />
      </Link>
    </div>
  );
}

/** Secondary CTA: the current landing's dark gradient-border button. */
export function SecondaryButton({ cta, className = "", equalHeight }: { cta: Cta; className?: string; equalHeight?: boolean }) {
  return (
    <Link
      href={cta.href}
      className={`group block rounded-xl bg-gradient-to-r from-slate-200 to-slate-400 p-[1px] focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-2 ${className}`}
    >
      <span className={`flex ${equalHeight ? "h-[4.5rem]" : "h-16"} items-center gap-4 rounded-xl bg-slate-900 px-6 transition-colors group-hover:bg-slate-800`}>
        <cta.Icon className="h-6 w-6 shrink-0 text-slate-300" strokeWidth={1.75} />
        <span className="flex-1 text-lg font-semibold leading-snug text-slate-200 group-hover:text-white transition-colors">{cta.action}</span>
        <ArrowRight className="h-5 w-5 shrink-0 text-slate-300 transition-transform group-hover:translate-x-1" strokeWidth={1.75} />
      </span>
    </Link>
  );
}

/** Tertiary CTA: same shape and height as the others, light glass fill; opens the intro video in place. */
export function TertiaryButton({ isLight, onClick, className = "" }: Props & { onClick: () => void; className?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`group flex h-[4.5rem] w-full items-center gap-4 rounded-xl border px-6 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-2 ${
        isLight ? "border-slate-300 bg-white/80 text-slate-800 hover:bg-white" : "border-white/15 bg-white/10 text-slate-100 hover:bg-white/15"
      } ${className}`}
    >
      <Play className={`h-5 w-5 shrink-0 fill-current ${isLight ? "text-blue-600" : "text-blue-300"}`} />
      <span className="flex-1 text-lg font-semibold leading-snug">{VIDEO_BUTTON_LABEL}</span>
      <ArrowRight className={`h-5 w-5 shrink-0 transition-transform group-hover:translate-x-1 ${isLight ? "text-slate-500" : "text-slate-300"}`} strokeWidth={1.75} />
    </button>
  );
}

/** Softens the shared background photo so centered text stays readable. */
function Veil({ isLight }: Props) {
  return <div className={`absolute inset-0 z-0 pointer-events-none backdrop-blur-[3px] ${isLight ? "bg-white/40" : "bg-slate-950/50"}`} />;
}

/* ───────────── B · Side by side ─────────────
   Centered hero (video link under the headline), then the two main paths
   as equal-sized cards — the trial card carries the blue primary styling. */
function VariantSideBySide({ isLight }: Props) {
  const { openVideo, modal } = useIntroVideo();
  return (
    <>
      <Veil isLight={isLight} />
      <div className="relative z-10 flex-1 flex flex-col justify-center px-6 md:px-10 lg:px-16 pb-10">
        <div className="max-w-4xl mx-auto flex flex-col items-center text-center gap-4 mb-8">
          <Badge isLight={isLight} />
          <Wordmark isLight={isLight} className="text-[length:clamp(2.5rem,3.5vw,3.5rem)]" />
          <Headline isLight={isLight} />
          <div {...fade(0.4)}>
            <WatchVideoLink isLight={isLight} onClick={openVideo} />
          </div>
        </div>

        <ul className="grid grid-cols-1 md:grid-cols-2 gap-6 max-w-5xl w-full mx-auto">
          {[FIND, LEARN].map((c, i) => {
            const primary = c === FIND;
            const f = fade(0.45 + i * 0.08);
            return (
              <li key={c.href} className={f.className} style={f.style}>
                <div
                  className={`glass-panel relative h-full overflow-hidden rounded-3xl p-7 backdrop-blur-md flex flex-col gap-5 ${
                    primary ? (isLight ? "!border-blue-300/70 ring-1 ring-blue-200" : "!border-blue-400/30 ring-1 ring-blue-400/20") : ""
                  }`}
                >
                  <div className={`absolute -top-10 -right-10 w-44 h-44 rounded-full blur-3xl pointer-events-none ${primary ? "bg-blue-500/30" : "bg-blue-500/10"}`} />
                  <div className="relative z-10 flex items-start gap-4 flex-1">
                    <IconTile isLight={isLight} Icon={c.Icon} primary={primary} />
                    <p className={`text-xl font-medium leading-snug pt-1 ${isLight ? "text-slate-800" : "text-slate-100"}`}>{c.question}</p>
                  </div>
                  <div className="relative z-10">{primary ? <PrimaryButton cta={c} /> : <SecondaryButton cta={c} className="[&>span]:h-20" />}</div>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
      {modal}
    </>
  );
}

/* ───────────── C · Hero video ─────────────
   The photo doubles as the video poster (a big play button on it); the
   glass panel holds the headline and just the two paths, as chat-style
   suggestion chips — trials filled blue, Alzheimer's light. */
function Chip({ cta, primary, delay }: Props & { cta: Cta; primary?: boolean; delay: number }) {
  const f = fade(delay);
  return (
    <Link
      href={cta.href}
      className={`${f.className} group flex items-center gap-4 rounded-[22px] px-4 text-left transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-2 ${
        primary
          ? "py-5 bg-gradient-to-r from-blue-600 to-blue-500 hover:from-blue-700 hover:to-blue-600 text-white shadow-lg shadow-blue-500/30"
          : "py-4 bg-slate-900 hover:bg-slate-800 text-slate-100 ring-1 ring-slate-400/30"
      }`}
      style={f.style}
    >
      <span className={`shrink-0 w-12 h-12 rounded-full flex items-center justify-center ${primary ? "bg-white/20" : "bg-white/10"} text-white`}>
        <cta.Icon className="w-6 h-6" strokeWidth={1.75} />
      </span>
      <span className="flex-1 min-w-0">
        <span className={`block font-semibold tracking-tight ${primary ? "text-2xl" : "text-xl"}`}>{cta.action}</span>
        <span className={`block text-base leading-snug mt-0.5 ${primary ? "text-blue-50" : "text-slate-300"}`}>{cta.question}</span>
      </span>
      <ArrowRight className={`shrink-0 w-6 h-6 group-hover:translate-x-1 transition-transform text-white`} strokeWidth={2} />
    </Link>
  );
}

function VariantHeroVideo({ isLight }: Props) {
  const { openVideo, modal } = useIntroVideo();
  return (
    <>
      <div className="relative z-10 flex-1 flex items-center px-6 md:px-10 lg:px-16 pb-12 gap-10">
        {/* Play button on the photo */}
        <div className="hidden lg:flex flex-1 items-end self-stretch pb-6">
          <button type="button" onClick={openVideo} className="group flex items-center gap-5 rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 animate-custom-fade-in-up" style={{ animationDelay: "0.5s" }}>
            <span className="relative flex h-24 w-24 items-center justify-center">
              <span className="absolute inset-0 rounded-full bg-white/50 animate-ping [animation-duration:2.4s] motion-reduce:hidden" />
              <span className={`glass-panel relative flex h-24 w-24 items-center justify-center rounded-full backdrop-blur-md transition-transform group-hover:scale-105 ${isLight ? "!bg-white/80" : "!bg-slate-900/70"}`}>
                <Play className={`ml-1.5 h-10 w-10 fill-current ${isLight ? "text-blue-600" : "text-blue-300"}`} />
              </span>
            </span>
            <span className={`glass-panel rounded-2xl px-5 py-3 text-left backdrop-blur-md ${isLight ? "!bg-white/70" : "!bg-slate-900/60"}`}>
              <span className={`block text-xl font-semibold ${isLight ? "text-slate-800" : "text-white"}`}>{VIDEO_LABEL}</span>
              <span className={`block text-base ${isLight ? "text-slate-600" : "text-slate-400"}`}>New here? A 1-minute tour</span>
            </span>
          </button>
        </div>

        <div className="w-full lg:w-[54%] xl:w-[50%] animate-custom-fade-in-up" style={{ animationDelay: "0.2s" }}>
          <div className="glass-panel relative overflow-hidden rounded-[2rem] p-8 backdrop-blur-md">
            <div className="absolute -top-16 -right-16 w-56 h-56 bg-blue-500/20 rounded-full blur-3xl pointer-events-none" />
            <div className="relative z-10 flex flex-col gap-4">
              <Badge isLight={isLight} />
              <Wordmark isLight={isLight} className="text-[length:clamp(2.25rem,3vw,3rem)]" />
              <Headline isLight={isLight} className="!text-[length:clamp(1.625rem,2.1vw,2.25rem)]" />
              <WatchVideoLink isLight={isLight} onClick={openVideo} className="lg:hidden" />
              <div className={`h-px my-1 ${isLight ? "bg-slate-300/60" : "bg-white/10"}`} />
              <SectionLabel isLight={isLight}>Where would you like to start?</SectionLabel>
              <div className="flex flex-col gap-3">
                <Chip isLight={isLight} cta={FIND} primary delay={0.4} />
                <Chip isLight={isLight} cta={LEARN} delay={0.48} />
              </div>
            </div>
          </div>
        </div>
      </div>
      {modal}
    </>
  );
}

/* ───────────── D · Conversation ─────────────
   Plays out like the in-app chat: TrialChat "types", sends a few short
   messages (the headline quote is the big one), then offers replies in
   user-bubble style — the trial reply filled blue. Tapping a path "sends"
   it; "How does TrialChat work?" plays the intro video in place. */
const C_STEPS = 5; // typing, hello, quote, question, replies

function VariantConversation({ isLight }: Props) {
  const router = useRouter();
  const { openVideo, modal } = useIntroVideo();
  const [step, setStep] = useState(0);
  const [sent, setSent] = useState<Cta | null>(null);

  useEffect(() => {
    [FIND, LEARN].forEach((c) => router.prefetch(c.href));
  }, [router]);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setStep(C_STEPS);
      return;
    }
    const delays = [700, 650, 900, 600];
    const timers: ReturnType<typeof setTimeout>[] = [];
    let t = 0;
    delays.forEach((d, i) => {
      t += d;
      timers.push(setTimeout(() => setStep(i + 2), t));
    });
    setStep(1);
    return () => timers.forEach(clearTimeout);
  }, []);

  const send = (c: Cta) => {
    if (sent) return;
    setSent(c);
    setTimeout(() => router.push(c.href), 450);
  };

  const bubble = `glass-panel backdrop-blur-md rounded-[22px] rounded-tl-md px-5 py-3.5 w-fit max-w-full ${isLight ? "!bg-white/75 text-slate-800" : "!bg-slate-900/70 text-slate-100"}`;
  const pop = "animate-custom-fade-in-up";
  const replyBase = `${pop} group flex items-center gap-3 rounded-[22px] rounded-br-md text-left transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-2`;
  const light = isLight ? "bg-blue-50 hover:bg-blue-100 text-slate-800 shadow-sm ring-1 ring-blue-100" : "bg-blue-500/15 hover:bg-blue-500/25 text-slate-100 ring-1 ring-blue-400/20";
  const filled = "bg-gradient-to-r from-blue-600 to-blue-500 hover:from-blue-700 hover:to-blue-600 text-white shadow-lg shadow-blue-500/30";

  return (
    <>
      <Veil isLight={isLight} />
      <div className="relative z-10 flex-1 flex items-center justify-center px-6 md:px-10 lg:px-16 pb-12">
        <div className="w-full max-w-3xl flex flex-col gap-4" aria-live="polite">
          <div className="flex items-start gap-4">
            <BrandAvatar isLight={isLight} />
            <div className="flex-1 min-w-0 flex flex-col gap-2.5">
              <p className={`text-sm font-medium ${isLight ? "text-slate-500" : "text-slate-400"}`}>
                <span className="font-light">trial</span><span className="font-bold">chat</span>
              </p>
              {step >= 2 && <p className={`${bubble} ${pop} text-xl font-semibold tracking-tight`}>Hi there 👋 I&apos;m TrialChat.</p>}
              {step >= 3 && (
                <h1 className={`${bubble} ${pop} font-light tracking-tight leading-[1.3] text-[length:clamp(1.75rem,2.4vw,2.5rem)] !px-6 !py-5`}>
                  <HeadlineText isLight={isLight} lead="I’m" />
                </h1>
              )}
              {step >= 4 && <p className={`${bubble} ${pop} text-xl`}>What would you like to do first?</p>}
              {step >= 1 && step < C_STEPS && (
                <span className={`${bubble} inline-flex items-center gap-1.5 !py-4`} aria-label="TrialChat is typing">
                  {[0, 150, 300].map((d) => (
                    <span key={d} className={`w-2.5 h-2.5 rounded-full animate-bounce ${isLight ? "bg-slate-400" : "bg-slate-500"}`} style={{ animationDelay: `${d}ms` }} />
                  ))}
                </span>
              )}
            </div>
          </div>

          {step >= C_STEPS && (
            <div className="flex flex-col items-end gap-2.5 pl-16">
              {sent ? (
                <>
                  <span className={`${replyBase} ${filled} px-6 py-4 text-xl`}>
                    <sent.Icon className="shrink-0 w-6 h-6" strokeWidth={1.75} />
                    {sent.reply}
                  </span>
                  <span className={`${pop} text-sm ${isLight ? "text-slate-500" : "text-slate-400"}`}>Opening…</span>
                </>
              ) : (
                <>
                  <p className={`${pop} text-sm font-medium ${isLight ? "text-slate-500" : "text-slate-400"}`}>Tap a reply</p>
                  <button type="button" onClick={() => send(FIND)} className={`${replyBase} ${filled} px-6 py-4 text-xl font-semibold`}>
                    <MapPin className="shrink-0 w-6 h-6" strokeWidth={1.75} />
                    {FIND.reply}
                    <ArrowRight className="shrink-0 w-5 h-5 group-hover:translate-x-1 transition-transform" strokeWidth={2} />
                  </button>
                  <button type="button" onClick={() => send(LEARN)} className={`${replyBase} ${light} px-5 py-3.5 text-xl`} style={{ animationDelay: "0.12s" }}>
                    <BookOpen className={`shrink-0 w-6 h-6 ${isLight ? "text-blue-600" : "text-blue-300"}`} strokeWidth={1.75} />
                    {LEARN.reply}
                  </button>
                  <button type="button" onClick={openVideo} className={`${replyBase} ${light} px-5 py-3 text-lg`} style={{ animationDelay: "0.24s" }}>
                    <Play className={`shrink-0 w-5 h-5 fill-current ${isLight ? "text-blue-600" : "text-blue-300"}`} />
                    {VIDEO_REPLY}
                    <span className={`text-sm ${isLight ? "text-slate-500" : "text-slate-400"}`}>1-min video</span>
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>
      {modal}
    </>
  );
}

export function LandingVariantView({ variant, isLight }: { variant: LandingVariant } & Props) {
  if (variant === "a") return <VariantSideBySide isLight={isLight} />;
  if (variant === "b") return <VariantHeroVideo isLight={isLight} />;
  return <VariantConversation isLight={isLight} />;
}

/** Prototype-only switcher for comparing landing variants. */
export function LandingVariantSwitcher({ current, onChange }: { current: LandingVariant | null; onChange: (v: LandingVariant | null) => void }) {
  const opts: { v: LandingVariant | null; label: string }[] = [
    { v: null, label: "A · Stacked trio" },
    { v: "a", label: "B · Side by side" },
    { v: "b", label: "C · Hero video" },
    { v: "c", label: "D · Conversation" },
  ];
  return (
    <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 flex gap-1 rounded-full bg-slate-900/90 p-1 text-sm text-white shadow-xl backdrop-blur">
      {opts.map((o) => (
        <button
          key={o.label}
          onClick={() => onChange(o.v)}
          className={`rounded-full px-4 py-2 transition-colors ${current === o.v ? "bg-white text-slate-900 font-semibold" : "hover:bg-white/10"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
