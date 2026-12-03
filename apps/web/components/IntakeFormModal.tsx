"use client";

import { useState, useEffect } from "react";
import type { UserRole, ResponseStyle, UserIntent, IntakeData } from "@/lib/types/intake";
import { INTAKE_STORAGE_KEY } from "@/lib/types/intake";
import { ArrowLeft } from "lucide-react";
import { INTENT_QUESTION, ROLE_QUESTION, STYLE_QUESTION, type IntakeQuestion } from "@/lib/intakeOptions";
import { ChoiceCard } from "@/components/intake/ChoiceCard";
import { btnSecondary } from "@/components/page/Page";

interface IntakeFormModalProps {
  onComplete: (data: IntakeData) => void;
  onSkip?: () => void;
}

export function IntakeFormModal({ onComplete, onSkip }: IntakeFormModalProps) {
  const [step, setStep] = useState(1);
  const [intent, setIntent] = useState<UserIntent | null>('learn_about_alzheimer');
  const [role, setRole] = useState<UserRole | null>('user');
  const [responseStyle] = useState<ResponseStyle | null>('balanced');

  // Check if user has already completed intake
  useEffect(() => {
    const stored = localStorage.getItem(INTAKE_STORAGE_KEY);
    if (stored) {
      try {
        const data = JSON.parse(stored) as IntakeData;
        onComplete(data);
      } catch (error) {
        console.error('Failed to parse stored intake data:', error);
      }
    }
  }, [onComplete]);

  const complete = (overrides?: Partial<IntakeData>) => {
    const data: IntakeData = {
      intent,
      role,
      response_style: responseStyle,
      completed_at: new Date().toISOString(),
      ...overrides,
    };
    localStorage.setItem(INTAKE_STORAGE_KEY, JSON.stringify(data));
    // Same-tab `storage` events don't fire for the tab that wrote the
    // change, so listeners like Header's clinician-role check (and now
    // ClinicianModeBanner) need this explicit signal to update without a
    // reload.
    window.dispatchEvent(new CustomEvent("intake-role-updated"));
    onComplete(data);
  };

  // Brief selected state before advancing, so the click visibly "lands" before the step changes.
  const [picked, setPicked] = useState<string | null>(null);
  const [direction, setDirection] = useState<"forward" | "back">("forward");
  const go = (next: number) => {
    setDirection(next > step ? "forward" : "back");
    setPicked(null);
    setStep(next);
  };
  const pick = (value: string, then: () => void) => {
    if (picked) return;
    setPicked(value);
    setTimeout(then, 160);
  };

  const handleSkipAll = () => {
    if (onSkip) {
      onSkip();
    } else {
      complete();
    }
  };

  const steps = [
    { question: INTENT_QUESTION, onSelect: (v: UserIntent) => pick(v, () => { setIntent(v); go(2); }), onSkip: handleSkipAll },
    { question: ROLE_QUESTION, onSelect: (v: UserRole) => pick(v, () => { setRole(v); go(3); }), onSkip: () => go(3) },
    { question: STYLE_QUESTION, onSelect: (v: ResponseStyle) => pick(v, () => complete({ response_style: v })), onSkip: () => complete() },
  ] as const;
  const current = steps[step - 1];
  const question = current.question as IntakeQuestion<string>;
  const onSelect = current.onSelect as (v: string) => void;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-sm animate-modal-backdrop-in">
      <div role="dialog" aria-modal="true" aria-labelledby="intake-title" className="relative w-full max-w-md m-4 overflow-hidden rounded-2xl border border-blue-100 dark:border-blue-900/40 bg-white dark:bg-slate-900 p-6 shadow-2xl shadow-blue-900/10 text-slate-800 dark:text-slate-100 animate-modal-card-in">
        {/* Soft brand glow behind the header — same as the Find-your-match modal. */}
        <div aria-hidden className="pointer-events-none absolute -top-24 left-1/2 h-48 w-80 -translate-x-1/2 rounded-full bg-gradient-to-r from-blue-400/20 to-sky-300/20 blur-3xl dark:from-blue-500/15 dark:to-sky-400/10" />

        {/* Step dots: current step stretches into a pill, completed steps stay blue. */}
        <div role="progressbar" aria-label="Setup progress" aria-valuemin={1} aria-valuemax={3} aria-valuenow={step} className="relative mb-4 flex items-center gap-1.5">
          {[1, 2, 3].map((i) => (
            <span
              key={i}
              className={`h-1.5 rounded-full transition-[width,background-color] duration-300 ease-[cubic-bezier(0.23,1,0.32,1)] ${
                i === step ? "w-5 bg-gradient-to-r from-blue-600 to-sky-500" : i < step ? "w-1.5 bg-blue-500" : "w-1.5 bg-slate-200 dark:bg-slate-700"
              }`}
            />
          ))}
        </div>

        {/* Every step sits in the same grid cell; the hidden ones only reserve
            the tallest step's height, so the dots and footer never move. */}
        <div className="relative grid">
          {steps.map((s, i) => i + 1 !== step && (
            <div key={`ghost-${i}`} aria-hidden inert className="invisible [grid-area:1/1]">
              <StepBody question={s.question as IntakeQuestion<string>} welcome={i === 0} />
            </div>
          ))}
          <div key={step} className={`[grid-area:1/1] ${direction === "forward" ? "animate-intake-step-forward" : "animate-intake-step-back"}`}>
            <StepBody question={question} welcome={step === 1} picked={picked} onSelect={onSelect} />
          </div>
        </div>

        <div className="mt-6 flex h-10 items-center justify-between gap-3">
          {step > 1 ? (
            <button type="button" onClick={() => go(step - 1)} className={btnSecondary}>
              <ArrowLeft aria-hidden className="h-4 w-4" />
              Back
            </button>
          ) : <span />}
          <button type="button" onClick={current.onSkip} className="text-sm font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white transition-colors">
            Skip for now
          </button>
        </div>
      </div>
    </div>
  );
}

function StepBody({ question, welcome, picked = null, onSelect }: { question: IntakeQuestion<string>; welcome: boolean; picked?: string | null; onSelect?: (v: string) => void }) {
  return (
    <>
      <h2 id={onSelect ? "intake-title" : undefined} className="text-xl font-semibold leading-snug">
        {welcome && <span className="bg-gradient-to-r from-blue-600 to-sky-500 bg-clip-text text-transparent">Welcome! </span>}
        {question.title}
      </h2>
      <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{question.description}</p>

      <div role="radiogroup" aria-label={question.title} className="mt-5 flex flex-col gap-3">
        {question.options.map((o) => (
          <ChoiceCard key={o.value} label={o.label} description={o.description} checked={picked === o.value} isDefault={o.value === question.defaultValue} onSelect={() => onSelect?.(o.value)} />
        ))}
      </div>
    </>
  );
}
