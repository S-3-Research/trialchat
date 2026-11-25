import { Check } from "lucide-react";
import updatesData from "@/data/updates.json";
import { PageShell, PageHeader, SectionHeading, PageFooter, cardCls } from "@/components/page/Page";

export default function UpdatesPage() {
  return (
    <PageShell>
      <PageHeader
        title="Development Updates"
        description="Track new features, improvements, and known issues."
        back={{ href: "/", label: "Back to home" }}
      />

      <div className="grid grid-cols-1 items-start gap-x-8 gap-y-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <section>
          <SectionHeading>Latest updates</SectionHeading>
          <div className="flex flex-col gap-4">
            {updatesData.latestUpdates.map((update) => (
              <article key={update.version} className={`${cardCls} p-5`}>
                <p className="mb-2 flex flex-wrap items-center gap-x-1.5 text-[0.8125rem] text-slate-500 dark:text-slate-400">
                  <span className="font-mono text-xs tabular-nums text-slate-400 dark:text-slate-500">{update.version}</span>
                  <span aria-hidden>·</span>
                  <time>{update.date}</time>
                  {update.isLatest && (
                    <span className="ml-1 inline-flex items-center gap-1.5 rounded-full bg-emerald-50 dark:bg-emerald-500/10 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-400">
                      <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                      Latest
                    </span>
                  )}
                </p>
                <h3 className="text-base font-semibold leading-snug text-slate-900 dark:text-white">{update.title}</h3>
                <ul className="mt-3 space-y-1.5 text-sm text-slate-600 dark:text-slate-300">
                  {update.items.map((item) => (
                    <li key={item} className="flex items-start gap-2">
                      <Check aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-emerald-500" strokeWidth={2.5} />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </article>
            ))}
          </div>
        </section>

        <div className="flex flex-col gap-8 lg:sticky lg:top-8">
          <section>
            <SectionHeading>Planned features</SectionHeading>
            <div className="flex flex-col gap-3">
              {updatesData.plannedFeatures.map((feature) => (
                <div key={feature.title} className={`${cardCls} flex items-start gap-3 p-5`}>
                  <span aria-hidden className="mt-1 h-3 w-3 shrink-0 rounded-full border-2 border-indigo-500 dark:border-indigo-400" />
                  <div className="min-w-0">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{feature.title}</h3>
                    <p className="mt-0.5 text-sm text-slate-500 dark:text-slate-400">{feature.description}</p>
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section>
            <SectionHeading>Known issues</SectionHeading>
            <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-600 p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              No known issues at this time.
            </div>
          </section>
        </div>
      </div>

      <PageFooter />
    </PageShell>
  );
}
