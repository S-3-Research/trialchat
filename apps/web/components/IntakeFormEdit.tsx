"use client";

import { useState, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import type { UserRole, ResponseStyle, UserIntent, IntakeData } from "@/lib/types/intake";
import { INTENT_QUESTION, ROLE_QUESTION, STYLE_QUESTION, type IntakeQuestion } from "@/lib/intakeOptions";
import { ChoiceCard } from "@/components/intake/ChoiceCard";
import { FloatingBar, FloatingLayer, btn, primaryColors } from "@/components/page/Page";

interface IntakeFormEditProps {
  initialData: IntakeData;
  onSave: (data: IntakeData) => void;
  isSaving?: boolean;
  /** Extra rows rendered after the intake questions (e.g. settings that apply immediately). */
  children?: ReactNode;
}

/** Title/description on the left, options as a card grid on the right (stacked on narrow screens). */
export function SettingsRow({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <section className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,3fr)] lg:gap-8">
      <div>
        <h2 className="text-lg font-semibold">{title}</h2>
        {description && <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">{description}</p>}
      </div>
      {children}
    </section>
  );
}

function QuestionRow<T extends string>({ question, value, onChange }: { question: IntakeQuestion<T>; value: T | null; onChange: (v: T) => void }) {
  return (
    <SettingsRow title={question.title} description={question.description}>
      <div role="radiogroup" aria-label={question.title} className="grid gap-3 sm:grid-cols-3">
        {question.options.map((o) => (
          <ChoiceCard key={o.value} label={o.label} description={o.description} checked={value === o.value} isDefault={o.value === question.defaultValue} onSelect={() => onChange(o.value)} />
        ))}
      </div>
    </SettingsRow>
  );
}

export function IntakeFormEdit({ initialData, onSave, isSaving = false, children }: IntakeFormEditProps) {
  const [role, setRole] = useState<UserRole | null>(initialData.role);
  const [responseStyle, setResponseStyle] = useState<ResponseStyle | null>(initialData.response_style);
  const [intent, setIntent] = useState<UserIntent | null>(initialData.intent);

  const handleSave = () => {
    onSave({ role, response_style: responseStyle, intent, completed_at: new Date().toISOString() });
  };
  const discard = () => {
    setRole(initialData.role);
    setResponseStyle(initialData.response_style);
    setIntent(initialData.intent);
  };

  const hasChanges =
    role !== initialData.role ||
    responseStyle !== initialData.response_style ||
    intent !== initialData.intent;

  return (
    <div className={`space-y-8 ${hasChanges ? "pb-24" : ""}`}>
      <QuestionRow question={INTENT_QUESTION} value={intent} onChange={setIntent} />
      <QuestionRow question={ROLE_QUESTION} value={role} onChange={setRole} />
      <QuestionRow question={STYLE_QUESTION} value={responseStyle} onChange={setResponseStyle} />
      {children}

      {hasChanges && (
        <FloatingLayer>
          <FloatingBar label="Unsaved changes">
            <span className="hidden sm:block text-sm text-slate-500 dark:text-slate-400 whitespace-nowrap">Your next chat will use these preferences</span>
            <span className="sm:hidden text-sm font-medium whitespace-nowrap">Unsaved changes</span>
            <button type="button" onClick={discard} disabled={isSaving} className={`${btn} h-9 px-3 text-slate-500 hover:text-slate-900 hover:bg-slate-100 dark:text-slate-400 dark:hover:text-white dark:hover:bg-slate-800`}>
              Discard
            </button>
            <button type="button" onClick={handleSave} disabled={isSaving} className={`${btn} h-9 px-4 ${primaryColors}`}>
              {isSaving && <Loader2 aria-hidden className="h-4 w-4 animate-spin" />}
              {isSaving ? "Saving…" : "Save changes"}
            </button>
          </FloatingBar>
        </FloatingLayer>
      )}
    </div>
  );
}
