"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { UserRound } from "lucide-react";
import { PageShell, PageHeader, btnPrimary, btnSecondary, fieldCls } from "@/components/page/Page";

interface UserProfile {
  id?: string;
  clerk_user_id?: string;
  full_name?: string;
  email?: string;
  age?: number;
  gender?: string;
  has_adrd?: boolean;
  diagnosis_type?: string;
  diagnosed_date?: string;
  current_medications?: string[];
  is_caregiver?: boolean;
  relationship_to_patient?: string;
  preferred_language?: string;
  location?: {
    city?: string;
    state?: string;
    country?: string;
  };
  mobility_status?: string;
  travel_radius_miles?: number;
}

export default function PersonalizationPage() {
  // Sign-in is not supported; all users are treated as guests.
  const isLoaded = true;
  const user = null as { fullName?: string | null; emailAddresses?: { emailAddress: string }[] } | null;
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  // 表单状态
  const [formData, setFormData] = useState<UserProfile>({
    full_name: "",
    email: "",
    age: undefined,
    gender: "",
    has_adrd: false,
    diagnosis_type: "",
    diagnosed_date: "",
    current_medications: [],
    is_caregiver: false,
    relationship_to_patient: "",
    preferred_language: "en",
    location: {},
    mobility_status: "",
    travel_radius_miles: undefined,
  });

  useEffect(() => {
    if (isLoaded && !user) {
      setLoading(false);
    }
  }, [isLoaded, user]);

  const loadProfile = useCallback(async () => {
    try {
      const response = await fetch("/api/profile");
      const data = await response.json();
      
      if (data.profile) {
        setProfile(data.profile);
        setFormData({
          ...data.profile,
          current_medications: data.profile.current_medications || [],
        });
      } else {
        // 用户还没有 profile，使用 Clerk 的数据预填充
        setFormData((prev) => ({
          ...prev,
          full_name: user?.fullName || "",
          email: user?.emailAddresses?.[0]?.emailAddress || "",
        }));
      }
    } catch (error) {
      console.error("Error loading profile:", error);
      setMessage({ type: "error", text: "Failed to load profile" });
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (user) {
      loadProfile();
    }
  }, [user, loadProfile]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setMessage(null);

    try {
      const response = await fetch("/api/profile", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(formData),
      });

      const data = await response.json();

      if (response.ok) {
        setProfile(data.profile);
        setMessage({ type: "success", text: "Profile updated successfully!" });
      } else {
        setMessage({ type: "error", text: data.error || "Failed to update profile" });
      }
    } catch (error) {
      console.error("Error updating profile:", error);
      setMessage({ type: "error", text: "An error occurred while updating profile" });
    } finally {
      setSaving(false);
    }
  };

  const handleClearProfile = async () => {
    if (!confirm("Are you sure you want to clear all your profile data? This action cannot be undone.")) {
      return;
    }

    setSaving(true);
    setMessage(null);

    try {
      const response = await fetch("/api/profile", {
        method: "DELETE",
      });

      if (response.ok) {
        setProfile(null);
        setFormData({
          full_name: user?.fullName || "",
          email: user?.emailAddresses?.[0]?.emailAddress || "",
          age: undefined,
          gender: "",
          has_adrd: false,
          diagnosis_type: "",
          diagnosed_date: "",
          current_medications: [],
          is_caregiver: false,
          relationship_to_patient: "",
          preferred_language: "en",
          location: {},
          mobility_status: "",
          travel_radius_miles: undefined,
        });
        setMessage({ type: "success", text: "Profile cleared successfully!" });
      } else {
        const data = await response.json();
        setMessage({ type: "error", text: data.error || "Failed to clear profile" });
      }
    } catch (error) {
      console.error("Error clearing profile:", error);
      setMessage({ type: "error", text: "An error occurred while clearing profile" });
    } finally {
      setSaving(false);
    }
  };

  const header = (
    <PageHeader
      title="Personalization"
      description="Manage your personal information and preferences."
      back={{ href: "/chat", label: "Back to chat" }}
    />
  );

  if (!isLoaded || loading) {
    return (
      <PageShell>
        {header}
        <div aria-hidden className="h-64 rounded-2xl border border-slate-200/80 dark:border-slate-700/70 bg-white dark:bg-slate-900 animate-pulse motion-reduce:animate-none" />
      </PageShell>
    );
  }

  if (!user) {
    return (
      <PageShell>
        {header}
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-600 p-12 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-blue-50 text-blue-600 dark:bg-blue-500/10 dark:text-blue-400">
            <UserRound aria-hidden className="h-6 w-6" />
          </div>
          <h2 className="text-xl font-semibold">Sign in required</h2>
          <p className="mt-2 text-slate-500 dark:text-slate-400">Please sign in to manage your personal information and preferences.</p>
          <button disabled title="Sign-in is temporarily disabled" className={`${btnPrimary} mt-4`}>
            Sign-in coming soon
          </button>
        </div>
      </PageShell>
    );
  }

  const set = (patch: Partial<UserProfile>) => setFormData({ ...formData, ...patch });
  const setLocation = (patch: NonNullable<UserProfile["location"]>) => set({ location: { ...formData.location, ...patch } });
  const toInt = (v: string) => (v ? parseInt(v) : undefined);

  return (
    <PageShell>
      {header}

      {message && (
        <div
          role={message.type === "error" ? "alert" : "status"}
          className={`mb-6 rounded-xl px-4 py-3 text-sm ${
            message.type === "success"
              ? "bg-green-50 text-green-800 dark:bg-green-900/20 dark:text-green-300"
              : "bg-red-50 text-red-800 dark:bg-red-900/20 dark:text-red-300"
          }`}
        >
          {message.text}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-8">
        <FormRow title="Basic information">
          <Field label="Full name"><input type="text" value={formData.full_name || ""} onChange={(e) => set({ full_name: e.target.value })} className={fieldCls} /></Field>
          <Field label="Email"><input type="email" value={formData.email || ""} onChange={(e) => set({ email: e.target.value })} className={fieldCls} /></Field>
          <Field label="Age"><input type="number" value={formData.age || ""} onChange={(e) => set({ age: toInt(e.target.value) })} className={fieldCls} /></Field>
          <Field label="Gender">
            <select value={formData.gender || ""} onChange={(e) => set({ gender: e.target.value })} className={fieldCls}>
              <option value="">Select…</option>
              <option value="male">Male</option>
              <option value="female">Female</option>
              <option value="other">Other</option>
              <option value="prefer_not_to_say">Prefer not to say</option>
            </select>
          </Field>
        </FormRow>

        <FormRow title="Health information">
          <Check label="I have been diagnosed with ADRD" checked={formData.has_adrd || false} onChange={(v) => set({ has_adrd: v })} />
          {formData.has_adrd && <>
            <Field label="Diagnosis type"><input type="text" value={formData.diagnosis_type || ""} onChange={(e) => set({ diagnosis_type: e.target.value })} placeholder="e.g., Alzheimer's, Dementia, MCI" className={fieldCls} /></Field>
            <Field label="Diagnosed date"><input type="date" value={formData.diagnosed_date || ""} onChange={(e) => set({ diagnosed_date: e.target.value })} className={fieldCls} /></Field>
          </>}
          <Check label="I am a caregiver" checked={formData.is_caregiver || false} onChange={(v) => set({ is_caregiver: v })} />
          {formData.is_caregiver && (
            <Field label="Relationship to patient"><input type="text" value={formData.relationship_to_patient || ""} onChange={(e) => set({ relationship_to_patient: e.target.value })} placeholder="e.g., Spouse, Child, Friend" className={fieldCls} /></Field>
          )}
        </FormRow>

        <FormRow title="Location & preferences">
          <Field label="City"><input type="text" value={formData.location?.city || ""} onChange={(e) => setLocation({ city: e.target.value })} className={fieldCls} /></Field>
          <Field label="State"><input type="text" value={formData.location?.state || ""} onChange={(e) => setLocation({ state: e.target.value })} className={fieldCls} /></Field>
          <Field label="Mobility status">
            <select value={formData.mobility_status || ""} onChange={(e) => set({ mobility_status: e.target.value })} className={fieldCls}>
              <option value="">Select…</option>
              <option value="mobile">Mobile</option>
              <option value="limited">Limited</option>
              <option value="homebound">Homebound</option>
            </select>
          </Field>
          <Field label="Travel radius (miles)"><input type="number" value={formData.travel_radius_miles || ""} onChange={(e) => set({ travel_radius_miles: toInt(e.target.value) })} className={fieldCls} /></Field>
        </FormRow>

        <div className="flex flex-col-reverse gap-3 border-t border-slate-200 dark:border-slate-700 pt-6 sm:flex-row sm:justify-between">
          <button type="button" onClick={handleClearProfile} disabled={saving || !profile} className={`${btnSecondary} text-red-600 dark:text-red-400`}>
            Clear all data
          </button>
          <button type="submit" disabled={saving} className={btnPrimary}>
            {saving ? "Saving…" : "Save changes"}
          </button>
        </div>
      </form>
    </PageShell>
  );
}

/** Section title on the left, its fields in a two-column grid on the right (stacked on narrow screens). */
function FormRow({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,3fr)] lg:gap-8">
      <h2 className="text-lg font-semibold">{title}</h2>
      <div className="grid gap-4 sm:grid-cols-2">{children}</div>
    </section>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-300">{label}</span>
      {children}
    </label>
  );
}

function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex h-10 items-center gap-2 text-sm text-slate-700 dark:text-slate-300 sm:col-span-2">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="h-4 w-4 rounded border-slate-300 accent-blue-600" />
      {label}
    </label>
  );
}
