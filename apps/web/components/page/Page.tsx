import type { ReactNode } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";

/*
 * Shared frame for full pages under the main header (Bookmarks, FAQ, Updates,
 * Settings, Personalization) so they share one spacing scale:
 * page 32px top/bottom · header → content 32px · section heading → content 12px.
 */

export const btn = "inline-flex items-center justify-center gap-2 rounded-xl text-sm font-medium transition-[background-color,border-color,color,transform] duration-150 ease-out active:scale-[0.97] disabled:opacity-40 disabled:active:scale-100 disabled:cursor-not-allowed";
export const primaryColors = "bg-blue-600 text-white hover:bg-blue-700 shadow-sm shadow-blue-500/25";
export const btnSecondary = `${btn} h-10 px-4 border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800`;
export const btnPrimary = `${btn} h-10 px-4 ${primaryColors}`;
export const fieldCls = "h-10 w-full rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-4 text-base md:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 transition-colors focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/30 aria-invalid:border-red-400 dark:aria-invalid:border-red-500 aria-invalid:focus:ring-red-500/30";
export const cardCls = "rounded-2xl border border-slate-200/80 dark:border-slate-700/70 bg-white dark:bg-slate-900";

/**
 * Content measure inside the page frame. The frame (`page-container`) always matches the
 * Header, so wide pages line up with the logo; the narrow measure is centered in the frame
 * (title included) so its margins stay symmetric.
 * - wide: grids, multi-column layouts, tables, media (default)
 * - narrow: forms, settings and long-form text (768px, centered)
 * Don't add your own `mx-auto max-w-*` wrapper in a page; pick a width here instead.
 * Modals use their own sizes: `max-w-sm` for confirmations, `max-w-md` for forms.
 */
export type PageWidth = "wide" | "narrow";

const PAGE_WIDTH: Record<PageWidth, string> = {
  wide: "",
  narrow: "mx-auto max-w-3xl",
};

export function PageShell({
  children,
  className = "",
  width = "wide",
}: {
  children: ReactNode;
  className?: string;
  width?: PageWidth;
}) {
  // The inner `w-screen` layer sizes against the viewport rather than the scroller,
  // so a classic (non-overlay) scrollbar doesn't shift the content off the header's edges.
  return (
    <div className="flex-1 overflow-y-auto py-8 text-slate-800 dark:text-slate-100">
      <div className="overflow-x-clip">
        <div className="w-screen">
          <div className={`page-container ${className}`}>
            {width === "wide" ? children : <div className={PAGE_WIDTH[width]}>{children}</div>}
          </div>
        </div>
      </div>
    </div>
  );
}

export function PageHeader({ title, description, back }: { title: ReactNode; description?: ReactNode; back?: { href: string; label: string } }) {
  return (
    <div className="mb-8 flex flex-wrap items-start justify-between gap-4">
      <div>
        <h1 className="text-3xl font-bold">{title}</h1>
        {description && <p className="mt-1.5 text-slate-500 dark:text-slate-400">{description}</p>}
      </div>
      {back && (
        <Link href={back.href} className="mt-2 inline-flex items-center gap-1 text-sm font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white transition-colors">
          <ArrowLeft aria-hidden className="h-4 w-4" />
          {back.label}
        </Link>
      )}
    </div>
  );
}

export function SectionHeading({ children, description }: { children: ReactNode; description?: ReactNode }) {
  return (
    <div className="mb-3">
      <h2 className="text-lg font-semibold">{children}</h2>
      {description && <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">{description}</p>}
    </div>
  );
}

export function PageFooter() {
  return (
    <footer className="mt-12 border-t border-slate-200 pt-6 text-center text-sm text-slate-500 dark:border-slate-700 dark:text-slate-400">
      Developed by S-3 Research LLC
      <span aria-hidden className="mx-2">·</span>
      <Link href="/privacy" className="underline-offset-4 hover:text-slate-900 hover:underline dark:hover:text-white">
        Privacy
      </Link>
    </footer>
  );
}

/** Fixed bottom-center stack for FloatingBars / toasts. Pad the page (`pb-24`) while something is shown. */
export function FloatingLayer({ children }: { children: ReactNode }) {
  return <div className="pointer-events-none fixed inset-x-0 bottom-6 z-40 flex flex-col items-center gap-3 px-4">{children}</div>;
}

/** Floating action bar; slides up on mount. Render inside a FloatingLayer. */
export function FloatingBar({ children, label }: { children: ReactNode; label: string }) {
  return (
    <div role="region" aria-label={label} className="pointer-events-auto flex items-center gap-2 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white/95 dark:bg-slate-900/95 backdrop-blur p-2 pl-4 shadow-xl shadow-slate-900/10 transition-[opacity,transform] duration-200 ease-out starting:opacity-0 starting:translate-y-2">
      {children}
    </div>
  );
}
