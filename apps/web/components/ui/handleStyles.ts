/**
 * Shared look of the mobile "pull" handles (compact header handle in
 * Header.tsx, edge handles in AssistantPanel.tsx): a 16px-thick tab with a
 * 14px chevron, straddling the card edge (half in the 16px page gutter). A plain
 * color block, a step darker than the page, with a strong chevron (≈5:1 on
 * the fill) so it stays findable for low-vision users without shouting.
 */
export const HANDLE_IDLE_CLS = "bg-slate-300 text-slate-700 dark:bg-slate-700 dark:text-slate-200";
/** Chat replying / unread reply. */
export const HANDLE_ACTIVE_CLS = "bg-blue-500 text-white dark:bg-blue-400 dark:text-slate-950";
