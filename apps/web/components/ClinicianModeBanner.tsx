"use client";

import { useClinicianMode } from "@/hooks/useClinicianMode";
import ModeBanner, { collapseModeBanner } from "@/components/ModeBanner";

/**
 * Rendered above <Header /> (see (main)/layout.tsx) so it reads as a
 * standalone site-wide status strip rather than being visually attached
 * to the header bar. Logic lives in `useClinicianMode` (hooks/useClinicianMode.ts);
 * this component is presentation-only.
 */
export default function ClinicianModeBanner() {
  const { isClinicianMode, exitClinicianMode } = useClinicianMode();

  return (
    <ModeBanner id="clinician" active={isClinicianMode}>
      <div className="bg-emerald-600 dark:bg-emerald-700 text-white">
        <div className="page-container flex items-center justify-between gap-3 py-2">
          <div className="flex items-center gap-2">
            <svg className="w-4 h-4 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
            </svg>
            <span className="text-sm font-semibold tracking-wide">Clinician Mode</span>
            <span className="hidden sm:inline text-sm text-emerald-100">— viewing as a healthcare professional</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={exitClinicianMode}
              className="flex items-center gap-1.5 text-xs font-medium text-emerald-100 hover:text-white transition-colors whitespace-nowrap underline underline-offset-2 decoration-emerald-300 hover:decoration-white"
            >
              Exit clinician mode
            </button>
            <button
              type="button"
              onClick={() => collapseModeBanner("clinician")}
              aria-label="Collapse banner"
              className="p-1 -mr-1 rounded text-emerald-100 hover:text-white hover:bg-emerald-700/50 transition-colors"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth={2}>
                <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 15.75l7.5-7.5 7.5 7.5" />
              </svg>
            </button>
          </div>
        </div>
      </div>
    </ModeBanner>
  );
}
