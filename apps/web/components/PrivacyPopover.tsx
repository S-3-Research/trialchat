"use client";

import Link from "next/link";
import { Popover } from "@base-ui/react/popover";
import { ArrowRight, ShieldCheck } from "lucide-react";

/** Shield next to the "Ask TrialChat" title; click opens a short privacy summary. */
export function PrivacyPopover() {
  return (
    <Popover.Root>
      <Popover.Trigger
        aria-label="Privacy info"
        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-slate-400/70 dark:text-slate-500/80 hover:text-blue-600 dark:hover:text-blue-400 data-[popup-open]:text-blue-600 dark:data-[popup-open]:text-blue-400 transition-colors"
      >
        <ShieldCheck aria-hidden className="h-4 w-4" strokeWidth={2} />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner side="bottom" align="start" sideOffset={6} collisionPadding={12} className="z-50">
          <Popover.Popup className="w-72 origin-[var(--transform-origin)] rounded-2xl border border-slate-200/80 dark:border-slate-700/70 bg-white dark:bg-slate-900 p-4 text-sm text-slate-600 dark:text-slate-300 shadow-[0_12px_32px_-8px_rgba(15,23,42,0.18)] outline-none transition-[opacity,transform] duration-150 ease-out data-[starting-style]:scale-95 data-[starting-style]:opacity-0 data-[ending-style]:scale-95 data-[ending-style]:opacity-0">
            <Popover.Title className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
              <ShieldCheck aria-hidden className="h-4 w-4 text-blue-600 dark:text-blue-400" strokeWidth={2} />
              Your privacy
            </Popover.Title>
            <Popover.Description render={<div />} className="mt-2 space-y-2 leading-relaxed">
              <p>No account or personal info needed. Chats are saved anonymously so you can return to them, and you can delete them anytime.</p>
              <p>Please don&apos;t share names or contact info.</p>
            </Popover.Description>
            <Link href="/privacy" className="group mt-3 inline-flex items-center gap-1 font-medium text-blue-600 dark:text-blue-400 hover:text-blue-700 dark:hover:text-blue-300">
              Read more
              <ArrowRight aria-hidden className="h-3.5 w-3.5 transition-transform duration-150 group-hover:translate-x-0.5" />
            </Link>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
