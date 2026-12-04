"use client";

import { useContactRequests } from "@/hooks/useContactRequests";
import { SectionHeading, btnSecondary, cardCls } from "@/components/page/Page";

/** Settings: shows and clears the contact details remembered for "Contact trial site". */
export function ContactInfoSettings() {
  const { profile, forgetProfile } = useContactRequests();
  return (
    <section className="mt-10">
      <SectionHeading description="Used to pre-fill “Contact trial site” requests. Stored only in this browser.">
        Saved contact details
      </SectionHeading>
      <div className={`${cardCls} flex flex-wrap items-center justify-between gap-3 p-5 text-sm`}>
        {profile ? (
          <>
            <div className="min-w-0">
              <p className="font-semibold text-slate-900 dark:text-white">{profile.name}</p>
              <p className="truncate text-slate-500 dark:text-slate-400">{[profile.email, profile.phone].filter(Boolean).join(" · ")}</p>
            </div>
            <button type="button" onClick={forgetProfile} className={btnSecondary}>Clear saved details</button>
          </>
        ) : (
          <p className="text-slate-500 dark:text-slate-400">No contact details saved on this device.</p>
        )}
      </div>
    </section>
  );
}
