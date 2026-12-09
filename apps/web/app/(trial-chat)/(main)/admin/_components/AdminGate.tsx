"use client";

import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const SESSION_KEY = "admin_authed";
const PASSWORD_KEY = "admin_password";

const AdminContext = createContext<{ password: string } | null>(null);

/** Admin password for API calls (sent as `x-admin-password`). Only usable under the admin layout. */
export function useAdmin(): { password: string } {
  const ctx = useContext(AdminContext);
  if (!ctx) throw new Error("useAdmin must be used inside the admin layout");
  return ctx;
}

const SECTIONS = [
  { href: "/admin/links", label: "Link tracking" },
  { href: "/admin/user-testing", label: "User testing" },
];

function AdminLogin({ onSuccess }: { onSuccess: (password: string) => void }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/admin-auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const data = await res.json();
      if (data.success) {
        sessionStorage.setItem(SESSION_KEY, "1");
        sessionStorage.setItem(PASSWORD_KEY, password);
        onSuccess(password);
      } else {
        setError(data.error ?? "Incorrect password");
        setPassword("");
        inputRef.current?.focus();
      }
    } catch {
      setError("Network error");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="h-full w-full flex items-center justify-center">
      <div className="w-full max-w-sm px-6">
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 bg-white/95 dark:bg-slate-900/95 backdrop-blur-xl p-8 shadow-sm">
          <div className="mb-6 text-center">
            <div className="inline-flex items-center justify-center w-10 h-10 rounded-full bg-slate-100 dark:bg-slate-800 mb-3">
              <svg className="w-5 h-5 text-slate-500 dark:text-slate-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
              </svg>
            </div>
            <h2 className="text-lg font-semibold text-slate-800 dark:text-white">Admin Access</h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Enter password to continue</p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <input
              ref={inputRef}
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password"
              autoComplete="current-password"
              className="w-full rounded-lg border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-slate-800 px-4 py-2.5 text-sm text-slate-800 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 outline-none focus:ring-2 focus:ring-blue-500/40 transition"
            />
            {error && <p className="text-xs text-red-500 dark:text-red-400">{error}</p>}
            <button
              type="submit"
              disabled={loading || !password}
              className="w-full rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-medium py-2.5 transition-colors"
            >
              {loading ? "Verifying…" : "Sign in"}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

function AdminNav({ onSignOut }: { onSignOut: () => void }) {
  const pathname = usePathname();
  return (
    <div className="page-container shrink-0 pt-6">
      <div className="flex items-center justify-between gap-4 border-b border-slate-200 dark:border-white/10">
        <nav aria-label="Admin sections" className="-mb-px flex gap-6">
          {SECTIONS.map((s) => {
            const active = pathname === s.href || pathname.startsWith(`${s.href}/`);
            return (
              <Link
                key={s.href}
                href={s.href}
                aria-current={active ? "page" : undefined}
                className={`border-b-2 pb-3 text-sm font-medium transition-colors ${
                  active
                    ? "border-slate-900 text-slate-900 dark:border-white dark:text-white"
                    : "border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                }`}
              >
                {s.label}
              </Link>
            );
          })}
        </nav>
        <button
          onClick={onSignOut}
          className="pb-3 text-xs text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
        >
          Sign out
        </button>
      </div>
    </div>
  );
}

/** One sign-in for every admin section; children get the password via `useAdmin()`. */
export function AdminGate({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ checked: boolean; password: string | null }>({ checked: false, password: null });

  useEffect(() => {
    const authed = sessionStorage.getItem(SESSION_KEY) === "1";
    const password = sessionStorage.getItem(PASSWORD_KEY);
    setState({ checked: true, password: authed && password ? password : null });
  }, []);

  if (!state.checked) return null;
  if (!state.password) return <AdminLogin onSuccess={(password) => setState({ checked: true, password })} />;

  const signOut = () => {
    sessionStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(PASSWORD_KEY);
    setState({ checked: true, password: null });
  };

  return (
    <AdminContext.Provider value={{ password: state.password }}>
      <div className="flex min-h-0 flex-1 flex-col">
        <AdminNav onSignOut={signOut} />
        {children}
      </div>
    </AdminContext.Provider>
  );
}
