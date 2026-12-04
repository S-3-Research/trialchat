/**
 * The app's primary-CTA material (same as "Find trials" / the composer's
 * Send): a solid blue gradient with an inset highlight. Contact is the one
 * solid action on any trial surface; Ask and Save stay tinted / outlined.
 */
export const CONTACT_CTA =
  "inline-flex items-center justify-center gap-1.5 rounded-full bg-gradient-to-b from-blue-500 to-blue-600 font-semibold text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.28),0_2px_6px_-1px_rgb(37_99_235/0.45)] hover:to-blue-700 active:scale-[0.96] transition-transform duration-100 disabled:opacity-60 disabled:active:scale-100";

/** After a request was sent: a quiet, tinted confirmation (it no longer competes as the primary action). */
export const CONTACTED_PILL =
  "inline-flex items-center justify-center gap-1.5 rounded-full font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-500/10 hover:bg-emerald-100 dark:hover:bg-emerald-500/20 active:scale-[0.96] transition-[color,background-color,transform] duration-150";
