"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { PageShell } from "@/components/page/Page";
import { useAdmin } from "../_components/AdminGate";
import { formatBytes, formatDuration } from "./shared";

type RecordingRow = {
  id: string;
  created_at: string;
  participant: string;
  participant_label: string | null;
  invite_id: string | null;
  invite_note: string | null;
  status: "recording" | "complete";
  duration_ms: number | null;
  bytes: number;
};

type InviteRow = {
  id: string;
  created_at: string;
  participant: string;
  note: string | null;
  start_path: string;
  expires_at: string;
  revoked_at: string | null;
  sessions: number;
  status: "active" | "revoked" | "expired";
  token: string;
};

const inviteUrl = (token: string) => `${window.location.origin}/ut/${encodeURIComponent(token)}`;
const fmtDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

const PANEL = "rounded-xl border border-slate-200 bg-white/70 dark:border-white/10 dark:bg-white/5";
const TH = "px-4 py-2 font-medium";
const TD = "px-4 py-2";
const INPUT = "rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm dark:border-white/15 dark:bg-slate-900";

function CopyButton({ text, label = "Copy" }: { text: () => string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={() =>
        void navigator.clipboard.writeText(text()).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        })
      }
      className="rounded-md px-2 py-1 text-xs font-medium text-blue-600 hover:bg-blue-50 dark:text-blue-400 dark:hover:bg-blue-500/10"
    >
      {copied ? "Copied" : label}
    </button>
  );
}

function StatusBadge({ status }: { status: InviteRow["status"] }) {
  const styles = {
    active: "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300",
    revoked: "bg-slate-100 text-slate-500 dark:bg-white/5 dark:text-slate-400",
    expired: "bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300",
  };
  const text = { active: "Active", revoked: "Turned off", expired: "Expired" };
  return <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${styles[status]}`}>{text[status]}</span>;
}

function InviteCreator({ password, onCreated }: { password: string; onCreated: (link: string) => void }) {
  const [participant, setParticipant] = useState("");
  const [note, setNote] = useState("");
  const [startPath, setStartPath] = useState("/");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    const res = await fetch("/api/recordings/invites", {
      method: "POST",
      headers: { "content-type": "application/json", "x-admin-password": password },
      body: JSON.stringify({ participant, note, startPath }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) {
      setError(data.error ?? `HTTP ${res.status}`);
      return;
    }
    setParticipant("");
    setNote("");
    onCreated(inviteUrl(data.token));
  }

  return (
    <form onSubmit={create} className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <input
          required
          value={participant}
          onChange={(e) => setParticipant(e.target.value)}
          placeholder="Participant or group (e.g. P07)"
          className={`${INPUT} min-w-40 flex-1`}
        />
        <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note / task (optional)" className={`${INPUT} min-w-40 flex-[2]`} />
        <input
          value={startPath}
          onChange={(e) => setStartPath(e.target.value)}
          placeholder="Start page"
          title="Page the participant lands on after giving consent"
          className={`${INPUT} w-36 font-mono`}
        />
        <button type="submit" disabled={busy} className="rounded-lg bg-slate-900 px-3 py-1.5 text-sm text-white disabled:opacity-50 dark:bg-white dark:text-slate-900">
          {busy ? "Creating…" : "Create link"}
        </button>
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <p className="text-xs text-slate-500 dark:text-slate-400">
        Participants see a consent page first (where they can add their own label, so one link can serve several people), then
        land on the start page with recording running. Links are valid for 30 days unless turned off.
      </p>
    </form>
  );
}

export default function UserTestingPage() {
  const { password } = useAdmin();
  const [invites, setInvites] = useState<InviteRow[] | null>(null);
  const [rows, setRows] = useState<RecordingRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [newLink, setNewLink] = useState<string | null>(null);
  const [inviteFilter, setInviteFilter] = useState<InviteRow | null>(null);

  const load = useCallback(async () => {
    setError(null);
    const headers = { "x-admin-password": password };
    const [inv, rec] = await Promise.all([
      fetch("/api/recordings/invites", { headers }),
      fetch("/api/recordings", { headers }),
    ]);
    const [invData, recData] = await Promise.all([inv.json().catch(() => ({})), rec.json().catch(() => ({}))]);
    if (!inv.ok || !rec.ok) {
      setError(invData.error ?? recData.error ?? `HTTP ${inv.ok ? rec.status : inv.status}`);
      return;
    }
    setInvites(invData.invites);
    setRows(recData.recordings);
  }, [password]);

  useEffect(() => {
    void load();
  }, [load]);

  async function revoke(invite: InviteRow) {
    if (!confirm(`Turn off the link for "${invite.participant}"? It can't start new sessions afterwards; existing recordings are kept.`)) return;
    const res = await fetch(`/api/recordings/invites/${invite.id}/revoke`, { method: "POST", headers: { "x-admin-password": password } });
    if (!res.ok) setError(`Could not turn off link: HTTP ${res.status}`);
    await load();
  }

  const shown = inviteFilter ? rows?.filter((r) => r.invite_id === inviteFilter.id) : rows;

  return (
    <PageShell>
      <div className="space-y-8 text-slate-700 dark:text-slate-200">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-800 dark:text-white">User testing</h1>
            <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Invite links and session recordings (DOM replay + microphone audio)</p>
          </div>
          <button onClick={() => void load()} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm dark:border-white/15">
            Refresh
          </button>
        </div>

        {error && <p className="text-sm text-red-600">{error}</p>}

        <section className="space-y-3">
          <h2 className="text-lg font-semibold text-slate-800 dark:text-white">Invite links</h2>
          <InviteCreator
            password={password}
            onCreated={(link) => {
              setNewLink(link);
              void load();
            }}
          />
          {newLink && (
            <div className="flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2 dark:bg-emerald-500/10">
              <span className="text-xs font-medium text-emerald-700 dark:text-emerald-300">New link</span>
              <input readOnly value={newLink} className="min-w-0 flex-1 bg-transparent font-mono text-xs outline-none" />
              <CopyButton text={() => newLink} />
            </div>
          )}

          {invites && invites.length === 0 && <p className="text-sm text-slate-500">No invite links yet.</p>}
          {invites && invites.length > 0 && (
            <div className={`${PANEL} overflow-x-auto`}>
              <table className="w-full text-left text-sm">
                <thead className="text-xs uppercase text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className={TH}>Created</th>
                    <th className={TH}>Participant</th>
                    <th className={TH}>Note</th>
                    <th className={TH}>Start page</th>
                    <th className={TH}>Expires</th>
                    <th className={TH}>Status</th>
                    <th className={`${TH} text-right`}>Sessions</th>
                    <th className={TH} />
                  </tr>
                </thead>
                <tbody>
                  {invites.map((inv) => (
                    <tr key={inv.id} className="border-t border-slate-100 dark:border-white/5">
                      <td className={`${TD} whitespace-nowrap`}>{fmtDate(inv.created_at)}</td>
                      <td className={TD}>{inv.participant}</td>
                      <td className={`${TD} max-w-48 truncate`} title={inv.note ?? ""}>{inv.note ?? "—"}</td>
                      <td className={`${TD} font-mono text-xs`}>{inv.start_path}</td>
                      <td className={`${TD} whitespace-nowrap`}>{fmtDate(inv.expires_at)}</td>
                      <td className={TD}>
                        <StatusBadge status={inv.status} />
                      </td>
                      <td className={`${TD} text-right tabular-nums`}>
                        {inv.sessions > 0 ? (
                          <button onClick={() => setInviteFilter(inv)} className="text-blue-600 underline dark:text-blue-400" title="Show these sessions">
                            {inv.sessions}
                          </button>
                        ) : (
                          0
                        )}
                      </td>
                      <td className={`${TD} whitespace-nowrap text-right`}>
                        {inv.status === "active" && (
                          <>
                            <CopyButton text={() => inviteUrl(inv.token)} label="Copy link" />
                            <button
                              onClick={() => void revoke(inv)}
                              className="rounded-md px-2 py-1 text-xs font-medium text-slate-500 hover:bg-slate-100 hover:text-red-600 dark:text-slate-400 dark:hover:bg-white/10"
                            >
                              Turn off
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-lg font-semibold text-slate-800 dark:text-white">Recordings</h2>
            {inviteFilter && (
              <span className="inline-flex items-center gap-2 rounded-full bg-blue-50 px-3 py-1 text-xs text-blue-800 dark:bg-blue-500/10 dark:text-blue-200">
                From link: {inviteFilter.participant} · {fmtDate(inviteFilter.created_at)}
                <button onClick={() => setInviteFilter(null)} className="font-medium underline">
                  Show all
                </button>
              </span>
            )}
          </div>
          {shown && shown.length === 0 && <p className="text-sm text-slate-500">No recordings yet.</p>}
          {shown && shown.length > 0 && (
            <div className={`${PANEL} overflow-x-auto`}>
              <table className="w-full text-left text-sm">
                <thead className="text-xs uppercase text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className={TH}>Started</th>
                    <th className={TH}>Participant</th>
                    <th className={TH}>Label</th>
                    <th className={TH}>Note</th>
                    <th className={TH}>Status</th>
                    <th className={TH}>Length</th>
                    <th className={TH}>Size</th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((r) => (
                    <tr key={r.id} className="border-t border-slate-100 dark:border-white/5">
                      <td className={TD}>
                        <Link href={`/admin/user-testing/${r.id}`} className="text-blue-600 underline dark:text-blue-400">
                          {new Date(r.created_at).toLocaleString()}
                        </Link>
                      </td>
                      <td className={TD}>{r.participant}</td>
                      <td className={`${TD} max-w-40 truncate`} title={r.participant_label ?? ""}>{r.participant_label ?? "—"}</td>
                      <td className={`${TD} max-w-48 truncate`} title={r.invite_note ?? ""}>{r.invite_note ?? "—"}</td>
                      <td className={TD}>{r.status === "complete" ? "Complete" : "Unfinished"}</td>
                      <td className={`${TD} tabular-nums`}>{formatDuration(r.duration_ms)}</td>
                      <td className={`${TD} tabular-nums`}>{formatBytes(r.bytes)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Developer check without the consent flow: <code>/recorder-test?invite=…</code>
          </p>
        </section>
      </div>
    </PageShell>
  );
}
