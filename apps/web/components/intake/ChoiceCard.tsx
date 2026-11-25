"use client";

/** Selectable option card (radio semantics) used by the intake modal and /settings. */
export function ChoiceCard({ label, description, checked, isDefault, onSelect }: { label: string; description: string; checked: boolean; isDefault?: boolean; onSelect: () => void }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={checked}
      onClick={onSelect}
      className={`group flex h-full w-full items-start gap-3 rounded-2xl border p-5 text-left transition-[border-color,background-color,box-shadow,transform] duration-200 ease-out active:scale-[0.98] ${
        checked
          ? "border-blue-300 dark:border-blue-500/50 bg-blue-50/50 dark:bg-blue-500/10"
          : "border-slate-200/80 dark:border-slate-700/70 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-600 hover:shadow-[0_8px_24px_-10px_rgba(15,23,42,0.14)]"
      }`}
    >
      <span
        aria-hidden
        className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition-colors duration-150 ${
          checked ? "border-blue-600 bg-blue-600" : "border-slate-300 dark:border-slate-600 group-hover:border-slate-400"
        }`}
      >
        <span className={`h-1.5 w-1.5 rounded-full bg-white transition-transform duration-150 ${checked ? "scale-100" : "scale-0"}`} />
      </span>
      <span className="min-w-0">
        <span className={`flex flex-wrap items-center gap-x-2 gap-y-1 text-base font-semibold leading-snug ${checked ? "text-blue-700 dark:text-blue-300" : "text-slate-900 dark:text-white"}`}>
          {label}
          {isDefault && <span className="rounded-full bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-xs font-medium text-slate-500 dark:text-slate-400">Default</span>}
        </span>
        <span className="mt-1 block text-sm text-slate-500 dark:text-slate-400">{description}</span>
      </span>
    </button>
  );
}
