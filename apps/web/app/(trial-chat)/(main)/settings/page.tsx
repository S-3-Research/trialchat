"use client";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { IntakeFormEdit } from "@/components/IntakeFormEdit";
import { ContactInfoSettings } from "@/components/contact/ContactInfoSettings";
import { PageShell, PageHeader, btnPrimary } from "@/components/page/Page";
import type { IntakeData } from "@/lib/types/intake";
import { INTAKE_STORAGE_KEY } from "@/lib/types/intake";

export default function SettingsPage() {
  const router = useRouter();
  const [intakeData, setIntakeData] = useState<IntakeData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    try {
      const stored = localStorage.getItem(INTAKE_STORAGE_KEY);
      if (stored) setIntakeData(JSON.parse(stored) as IntakeData);
    } catch (error) {
      console.error("[Settings] Error loading preferences:", error);
    } finally {
      setIsLoading(false);
    }
  }, []);

  const handleSave = async (data: IntakeData) => {
    setIsSaving(true);
    try {
      // Save to localStorage
      localStorage.setItem(INTAKE_STORAGE_KEY, JSON.stringify(data));

      window.dispatchEvent(new CustomEvent("intake-preferences-updated"));
      window.dispatchEvent(new CustomEvent("intake-role-updated"));

      // Redirect to chat
      router.push("/chat");
    } catch (error) {
      console.error("[Settings] Error saving preferences:", error);
    } finally {
      setIsSaving(false);
    }
  };

  const header = (
    <PageHeader
      title="General Preferences"
      description="Update your chat preferences. They are saved in this browser and used when you chat."
      back={{ href: "/chat", label: "Back to chat" }}
    />
  );

  if (isLoading) {
    return (
      <PageShell>
        {header}
        <div aria-hidden className="space-y-8 animate-pulse motion-reduce:animate-none">
          {[0, 1, 2].map((i) => (
            <div key={i} className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,3fr)] lg:gap-8">
              <div className="h-6 w-2/3 rounded-md bg-slate-200/70 dark:bg-slate-800/70" />
              <div className="grid gap-3 sm:grid-cols-3">
                {[0, 1, 2].map((j) => <div key={j} className="h-24 rounded-2xl border border-slate-200/80 dark:border-slate-700/70 bg-white dark:bg-slate-900" />)}
              </div>
            </div>
          ))}
        </div>
      </PageShell>
    );
  }

  return (
    <PageShell>
      {header}
      {intakeData ? (
        <IntakeFormEdit initialData={intakeData} onSave={handleSave} isSaving={isSaving} />
      ) : (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-600 p-12 text-center">
          <h2 className="text-xl font-semibold">No preferences yet</h2>
          <p className="mt-2 text-slate-500 dark:text-slate-400">Complete the intake form in chat to get started.</p>
          <Link href="/chat" className={`${btnPrimary} mt-4`}>Go to chat</Link>
        </div>
      )}
      <ContactInfoSettings />
    </PageShell>
  );
}
