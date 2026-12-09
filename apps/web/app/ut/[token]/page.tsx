import { Link2Off } from "lucide-react";
import { verifyInviteToken } from "@/lib/recordings/tokens";
import { checkInvite } from "@/lib/recordings/invites";
import { safeStartPath } from "@/lib/recordings/server";
import { LOGO_PATH } from "@/components/AppMenu";
import UtConsent from "./UtConsent";

export const metadata = { title: "TrialChat user research", robots: { index: false, follow: false } };

function Shell({ children }: { children: React.ReactNode }) {
  return (
    // flex-1: fill the root layout's flex body, whose own background is dark in every theme.
    <div className="relative isolate flex-1 bg-slate-50 text-slate-800 dark:bg-slate-950 dark:text-slate-100">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[28rem] bg-[radial-gradient(48rem_22rem_at_50%_-4rem,rgb(59_130_246/0.14),transparent)] dark:bg-[radial-gradient(48rem_22rem_at_50%_-4rem,rgb(96_165_250/0.12),transparent)]"
      />
      <main className="mx-auto w-full max-w-xl px-5 pb-16 pt-8 sm:pt-14">
        <div className="mb-10 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex size-9 items-center justify-center rounded-xl border border-slate-200 bg-gradient-to-br from-slate-100 to-white shadow-sm dark:border-white/10 dark:from-slate-700 dark:to-slate-900">
              <svg viewBox="0 0 24 24" className="size-5 text-slate-700 dark:text-slate-100" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d={LOGO_PATH} />
              </svg>
            </div>
            <span className="text-lg font-semibold tracking-tight">TrialChat</span>
          </div>
          <span className="rounded-full border border-slate-200 bg-white/70 px-2.5 py-1 text-xs font-medium text-slate-600 dark:border-white/10 dark:bg-white/5 dark:text-slate-300">
            User research
          </span>
        </div>
        {children}
      </main>
    </div>
  );
}

export default async function UtInvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token: raw } = await params;
  const token = decodeURIComponent(raw);
  const verified = verifyInviteToken(token);
  // Revoked links show the same "not valid" page, with the specific reason.
  const check = verified ? await checkInvite(verified).catch(() => ({ ok: false as const, reason: "We couldn't check this link. Please try again." })) : null;
  const invite = check?.ok ? verified : null;
  const reason = check && !check.ok ? check.reason : "It may have expired or been copied incompletely.";

  return (
    <Shell>
      {invite ? (
        <UtConsent token={token} participant={invite.participant} startPath={safeStartPath(invite.startPath)} />
      ) : (
        <div className="rounded-2xl border border-slate-200 bg-white/80 p-8 text-center shadow-sm dark:border-white/10 dark:bg-white/[0.03]">
          <div className="mx-auto flex size-11 items-center justify-center rounded-2xl bg-slate-100 text-slate-500 dark:bg-white/5 dark:text-slate-400">
            <Link2Off className="size-5" strokeWidth={1.75} />
          </div>
          <h1 className="mt-4 text-xl font-semibold tracking-tight">This invite link isn&apos;t valid</h1>
          <p className="mx-auto mt-2 max-w-sm text-sm text-slate-500 dark:text-slate-400">
            {reason} Please ask the research team for a new link.
          </p>
        </div>
      )}
    </Shell>
  );
}
