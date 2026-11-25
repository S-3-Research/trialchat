"use client";

import { useState, useEffect, useRef } from "react";
import { ArrowRight, X, Zap } from "lucide-react";
import { MATCH_PROFILE_KEY, readMatchProfile, type MatchProfile } from "@/lib/matchProfile";
import { fieldCls } from "@/components/page/Page";

export type { MatchProfile };

interface MatchProfileModalProps {
  onConfirm: (profile: MatchProfile, message: string) => void;
  onClose: () => void;
}

const GENDER_OPTIONS = [
  { value: "male", label: "Male" },
  { value: "female", label: "Female" },
  { value: "non-binary", label: "Non-binary" },
  { value: "prefer_not_to_say", label: "Prefer not to say" },
];

export function MatchProfileModal({ onConfirm, onClose }: MatchProfileModalProps) {
  const [age, setAge] = useState("");
  const [gender, setGender] = useState("");
  const [zipcode, setZipcode] = useState("");
  const [errors, setErrors] = useState<Partial<MatchProfile>>({});
  const ageRef = useRef<HTMLInputElement>(null);

  useEffect(() => { ageRef.current?.focus(); }, []);

  // Pre-fill from localStorage
  useEffect(() => {
    const profile = readMatchProfile();
    if (!profile) return;
    if (profile.age) setAge(profile.age);
    if (profile.gender) setGender(profile.gender);
    if (profile.zipcode) setZipcode(profile.zipcode);
  }, []);

  const validate = (): boolean => {
    const newErrors: Partial<MatchProfile> = {};
    if (!age || isNaN(Number(age)) || Number(age) < 1 || Number(age) > 120) {
      newErrors.age = "Please enter a valid age (1–120)";
    }
    if (!gender) {
      newErrors.gender = "Please select a gender";
    }
    if (!zipcode || !/^\d{5}(-\d{4})?$/.test(zipcode.trim())) {
      newErrors.zipcode = "Please enter a valid US ZIP code";
    }
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleConfirm = () => {
    if (!validate()) return;

    const profile: MatchProfile = { age: age.trim(), gender, zipcode: zipcode.trim() };

    // Persist to localStorage
    if (typeof window !== "undefined") {
      localStorage.setItem(MATCH_PROFILE_KEY, JSON.stringify(profile));
    }

    const genderLabel = GENDER_OPTIONS.find((g) => g.value === gender)?.label ?? gender;
    // Names a concrete condition (this app's domain — ADRD) and uses an
    // explicit imperative ("search now") rather than a vague "help me find"
    // — both nudge the intention classifier toward "trial_matching" and
    // give the agent enough to call `trial_search` immediately instead of
    // asking a follow-up question first.
    const message = `I am a ${age}-year-old ${genderLabel.toLowerCase()} living in ZIP code ${zipcode.trim()}, looking for clinical trials for Alzheimer's disease or related dementias (ADRD). Please search for matching trials now.`;

    onConfirm(profile, message);
  };

  const clearAll = () => {
    if (typeof window !== "undefined") localStorage.removeItem(MATCH_PROFILE_KEY);
    setAge("");
    setGender("");
    setZipcode("");
    setErrors({});
  };
  const hasAny = !!(age || gender || zipcode);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 overflow-y-auto bg-black/50 backdrop-blur-sm animate-modal-backdrop-in"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      {/* Centering wrapper — padding ensures the modal never clips at top/bottom on mobile */}
      <div className="flex min-h-full items-center justify-center p-4" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
        <form
          role="dialog"
          aria-modal="true"
          aria-labelledby="match-title"
          noValidate
          onSubmit={(e) => { e.preventDefault(); handleConfirm(); }}
          className="relative w-full max-w-md overflow-hidden rounded-2xl border border-blue-100 dark:border-blue-900/40 bg-white dark:bg-slate-900 p-6 shadow-2xl shadow-blue-900/10 text-slate-800 dark:text-slate-100 animate-modal-card-in"
        >
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="absolute right-4 top-4 z-10 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200 transition-colors"
          >
            <X className="h-4 w-4" />
          </button>

          {/* Soft brand glow behind the header */}
          <div aria-hidden className="pointer-events-none absolute -top-24 left-1/2 h-48 w-80 -translate-x-1/2 rounded-full bg-gradient-to-r from-blue-400/20 to-sky-300/20 blur-3xl dark:from-blue-500/15 dark:to-sky-400/10" />

          <div className="relative flex items-center gap-2.5 pr-8">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-50 to-sky-100 shadow-sm ring-1 ring-blue-100 dark:from-blue-900/40 dark:to-sky-900/30 dark:ring-blue-800/40">
              <Zap aria-hidden className="h-4 w-4 fill-current text-blue-600 dark:text-blue-400" />
            </div>
            <h2 id="match-title" className="bg-gradient-to-r from-blue-600 to-sky-500 bg-clip-text text-xl font-semibold leading-snug text-transparent">Find your match</h2>
          </div>
          <p className="relative mt-2 text-sm text-slate-500 dark:text-slate-400">Tell us a bit about yourself to find the most relevant clinical trials.</p>

          <div className="mt-5 space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">Age</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={120}
                  ref={ageRef}
                  value={age}
                  onChange={(e) => { setAge(e.target.value); setErrors((x) => ({ ...x, age: undefined })); }}
                  placeholder="e.g. 65"
                  aria-invalid={!!errors.age}
                  className={fieldCls}
                />
              </label>
              <label className="block">
                <span className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">ZIP code</span>
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="postal-code"
                  value={zipcode}
                  onChange={(e) => { setZipcode(e.target.value); setErrors((x) => ({ ...x, zipcode: undefined })); }}
                  placeholder="e.g. 10001"
                  maxLength={10}
                  aria-invalid={!!errors.zipcode}
                  className={fieldCls}
                />
              </label>
            </div>
            {(errors.age || errors.zipcode) && (
              <div role="alert" className="-mt-2 space-y-0.5 text-xs text-red-600 dark:text-red-400">
                {errors.age && <p>{errors.age}</p>}
                {errors.zipcode && <p>{errors.zipcode}</p>}
              </div>
            )}

            <div>
              <span id="match-gender" className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">Gender</span>
              <div role="radiogroup" aria-labelledby="match-gender" className="grid grid-cols-2 gap-2">
                {GENDER_OPTIONS.map((opt) => {
                  const checked = gender === opt.value;
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      role="radio"
                      aria-checked={checked}
                      onClick={() => { setGender(opt.value); setErrors((x) => ({ ...x, gender: undefined })); }}
                      className={`h-10 rounded-xl border px-3 text-sm font-medium transition-[border-color,background-color,color,transform] duration-150 ease-out active:scale-[0.97] ${
                        checked
                          ? "border-blue-300 dark:border-blue-500/50 bg-blue-50/50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300"
                          : `bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600 ${errors.gender ? "border-red-400 dark:border-red-500" : "border-slate-200/80 dark:border-slate-700/70"}`
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
              {errors.gender && <p role="alert" className="mt-1.5 text-xs text-red-600 dark:text-red-400">{errors.gender}</p>}
            </div>
          </div>

          {/* Signature CTA — same rotating shimmer border as the chat panel's "Find Matching Trials" button. */}
          <div className="mt-6 rounded-xl shadow-lg shadow-blue-500/25 transition-transform duration-150 ease-out hover:scale-[1.02] active:scale-[0.98] motion-reduce:hover:scale-100">
            <div className="shimmer-border-btn">
              <button
                type="submit"
                className="group flex h-11 w-full items-center justify-center gap-2 bg-white text-sm font-semibold transition-colors hover:bg-slate-50 focus:outline-none dark:bg-slate-900 dark:hover:bg-slate-800"
                style={{ borderRadius: "10px" }}
              >
                <Zap aria-hidden className="h-4 w-4 fill-current text-blue-600" />
                <span className="bg-gradient-to-r from-blue-600 to-sky-500 bg-clip-text text-transparent">Find matching trials</span>
                <ArrowRight aria-hidden className="h-4 w-4 text-sky-500 transition-transform duration-150 group-hover:translate-x-0.5" />
              </button>
            </div>
          </div>
          {hasAny && (
            <div className="mt-3 text-center">
              <button type="button" onClick={clearAll} className="text-xs font-medium text-slate-400 hover:text-slate-700 dark:text-slate-500 dark:hover:text-slate-300 transition-colors">
                Clear saved info
              </button>
            </div>
          )}
        </form>
      </div>
    </div>
  );
}
