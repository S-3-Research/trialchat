"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import { ArrowRight, ShieldCheck, Zap } from "lucide-react";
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
    // The chat record of this search. The search itself runs from the
    // structured profile (see `matchProfileToSearchArgs`), not this text.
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
          {/* Soft brand glow behind the header — same as the intake modal. */}
          <div aria-hidden className="pointer-events-none absolute -top-24 left-1/2 h-48 w-80 -translate-x-1/2 rounded-full bg-gradient-to-r from-blue-400/20 to-sky-300/20 blur-3xl dark:from-blue-500/15 dark:to-sky-400/10" />

          <div className="relative">
            <h2 id="match-title" className="text-xl font-semibold leading-snug">
              <span className="bg-gradient-to-r from-blue-600 to-sky-500 bg-clip-text text-transparent">Find your match</span>
            </h2>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Tell us a bit about yourself to find the most relevant clinical trials.</p>
          </div>

          <div className="relative mt-5 space-y-4">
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
              {/* Compact version of the intake modal's ChoiceCard: same border, fill and radio dot. */}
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
                      className={`group flex h-11 items-center gap-2.5 rounded-2xl border px-3.5 text-left text-sm font-semibold transition-[border-color,background-color,box-shadow,transform] duration-200 ease-out active:scale-[0.98] ${
                        checked
                          ? "border-blue-300 dark:border-blue-500/50 bg-blue-50/50 dark:bg-blue-500/10 text-blue-700 dark:text-blue-300"
                          : `bg-white dark:bg-slate-900 text-slate-900 dark:text-white hover:border-slate-300 dark:hover:border-slate-600 hover:shadow-[0_8px_24px_-10px_rgba(15,23,42,0.14)] ${errors.gender ? "border-red-400 dark:border-red-500" : "border-slate-200/80 dark:border-slate-700/70"}`
                      }`}
                    >
                      <span
                        aria-hidden
                        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition-colors duration-150 ${
                          checked ? "border-blue-600 bg-blue-600" : "border-slate-300 dark:border-slate-600 group-hover:border-slate-400"
                        }`}
                      >
                        <span className={`h-1.5 w-1.5 rounded-full bg-white transition-transform duration-150 ${checked ? "scale-100" : "scale-0"}`} />
                      </span>
                      {opt.label}
                    </button>
                  );
                })}
              </div>
              {errors.gender && <p role="alert" className="mt-1.5 text-xs text-red-600 dark:text-red-400">{errors.gender}</p>}
            </div>
          </div>

          <div className="relative mt-5 flex gap-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 px-3.5 py-3 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
            <ShieldCheck aria-hidden className="mt-px h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" strokeWidth={2} />
            <p>
              Used only to search for trials — no name or contact info needed. Saved on this device and in this chat, which you can delete anytime.{" "}
              <Link href="/privacy" className="font-medium underline underline-offset-2 hover:text-slate-900 dark:hover:text-white">Privacy</Link>
              {hasAny && (
                <>
                  {" · "}
                  <button type="button" onClick={clearAll} className="font-medium underline underline-offset-2 hover:text-slate-900 dark:hover:text-white">
                    Clear saved info
                  </button>
                </>
              )}
            </p>
          </div>

          <div className="relative mt-6 flex items-center justify-between gap-3">
            <button type="button" onClick={onClose} className="text-sm font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white transition-colors">
              Cancel
            </button>
            {/* Signature CTA — same rotating shimmer border as the chat panel's "Find Matching Trials" button. */}
            <div className="rounded-xl shadow-lg shadow-blue-500/25 transition-transform duration-150 ease-out hover:scale-[1.02] active:scale-[0.98] motion-reduce:hover:scale-100">
              <div className="shimmer-border-btn">
                <button
                  type="submit"
                  className="group flex h-10 items-center justify-center gap-2 bg-white px-4 text-sm font-semibold transition-colors hover:bg-slate-50 focus:outline-none dark:bg-slate-900 dark:hover:bg-slate-800"
                  style={{ borderRadius: "10px" }}
                >
                  <Zap aria-hidden className="h-4 w-4 fill-current text-blue-600" />
                  <span className="bg-gradient-to-r from-blue-600 to-sky-500 bg-clip-text text-transparent">Find matching trials</span>
                  <ArrowRight aria-hidden className="h-4 w-4 text-sky-500 transition-transform duration-150 group-hover:translate-x-0.5" />
                </button>
              </div>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
