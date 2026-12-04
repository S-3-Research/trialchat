# Saved Trials (bookmarks)

The feature is called **Saved Trials** in the UI (menu, page title, toasts and the
agent's links). Code, storage keys, scope types and the `/bookmarks` route keep
the "bookmark" naming so existing saved data and URLs keep working.

Entry point: `/bookmarks` (header navigation). Search results in
`/chat` and the full-page collection reuse `TrialCard` (the collection uses
`mode="saved"`: a checkbox instead of the result number, the saved date, and no
inline details).

On `/bookmarks`, clicking a card toggles selection; a floating bar then offers
Compare / Clear. Removing a bookmark shows an Undo toast for 5 seconds, which
restores the original record (same `createdAt` and snapshot). `/` focuses search.

## Ownership and persistence

Bookmarks are reference-only records, stored per existing guest user ID in
browser localStorage (`trialchat:bookmark:<userId>:<trialId>`). A key per trial
avoids losing unrelated additions from another tab. Bookmark actions are direct
storage mutations and never create chat messages or call the agent. Browser
storage errors are surfaced; same-tab events, storage events and window focus
refresh the collection. Test-mode visitors use their separate existing identity.

This follows the application's current guest-only model. It does not provide
account authentication, cross-device synchronization, or recovery after clearing
browser storage. A future authenticated bookmark repository can replace these
storage functions without changing the thread context contract.

Threads remain normal LangGraph threads, owned through their usual `userId`
metadata. There is no permanent bookmark thread. Creating from all bookmarks
uses `bookmark_full_snapshot`; creating from selected or single trials uses
`bookmark_picked_snapshot`. Creation saves `contextScope` — including each
trial's data as captured at bookmark time — into the graph checkpoint
before navigating. A card's Ask preset (Summarize / Explain eligibility) is a
complete question, so it is sent as soon as the conversation opens; the
`autoSend` thread-metadata flag is consumed server-side first, so a reload
never re-sends it. Compare / "Chat about all" open on scope-aware "Try asking"
suggestions (`lib/scopedPrompts.ts`) with an empty composer. Titles and scope
counts appear in normal history.

## Fixed conversation scope

The checkpoint is authoritative for membership. Once created, a bookmark or
selection scope cannot be cleared, replaced, or expanded. Legacy threads freeze
at their current saved membership; legacy revision fields are ignored. There is
no scope synchronization or revision UI. The proxy rejects explicit changes
with HTTP 409; the graph reducer preserves an existing snapshot even if a write
bypasses the proxy. It deliberately does not throw on overrides because failed
LangGraph run writes can remain pending and otherwise break history reads.

The Snapshot Panel reuses `TrialPanelShell`, `TrialCard` and `TrialDetailsSheet`,
so it looks and behaves like the regular Trial Panel: the same cards, clicking a
card opens the same details sheet (with previous/next), and the card's Ask
presets and the sheet's ask actions send questions to this conversation. Chat
can be minimized from its header (it folds into the ask bar under the Snapshot
Panel); entering a scoped thread starts in the side-by-side layout. Everything shown comes from the trial details saved at
capture time (never re-fetched). It has no bookmark toggle (in cards or the
sheet), "Ask my own question" pin, search/refine controls, "Your situation",
or pagination. Scope loading failures block the composer/search controls until
retry, rather than treating an unknown thread as a normal search thread.

The ordinary search bridge and search persistence adapter are disabled for scoped
threads. Scoped conversations always route to the tool-less trial Q&A
specialist (`trial_qa_agent`), which answers only from the saved snapshot
injected into its context. Discovery and web-search tools are unavailable,
including to hallucinated calls.
Follow-up suggestions are instructed to stay within the set. Requests for more
trials link to `/chat?new=1`, a fresh normal search conversation.

For all-bookmark snapshots, changed live membership shows an informational notice
and an action to create a new conversation with current bookmarks. Subset/single
selections do not incorrectly treat unselected bookmarks as later changes.
Empty collections direct back to Bookmarks. No existing messages are rewritten.

## Current trial data

The collection reads each trial's data directly from its stored bookmark using
[ClinicalTrials.gov API v2](https://clinicaltrials.gov/data-api/api), with bounded
client concurrency. Failed or unsupported IDs stay in the collection as ID-only
cards with an error; the collection refreshes automatically on window focus. Filtering does not delete records.
The resolver supports NCT IDs; non-NCT IDs remain saved but need a data-source
adapter to resolve their details.

Each bookmark stores a `TrialSnapshot` (`toTrialSnapshot`): title, status,
summary, eligibility summary, conditions, phases, ages, sex, study type,
interventions, dates, healthy-volunteer flag, links, and site-level locations
(facility, city/state/country, zip, site status, map link). Search-relative data
(`distance_miles`, match `reports`, rank) is never captured. Older bookmarks
saved before these fields existed simply show fewer details. The agent receives
the scope's snapshot each turn (minus map links); it is never refreshed from the
live collection or registry.

## Verification

- `npm test --workspace=apps/web`: bookmark isolation/idempotency, snapshot
  independence, fixed membership, empty-scope rejection, normal thread
  creation/failure handling, live details/missing IDs, existing search isolation.
- `npm test --workspace=apps/agent`: graph checkpoint/run immutability and tool restrictions.
- `npx tsc --noEmit -p apps/agent/tsconfig.json`
- Targeted ESLint for changed frontend files.
- Local Next.js route render verified for the collection and its controls.

Full web typecheck currently reports existing errors in `useVoiceInput.ts`
(SpeechRecognition declarations) and `lib/types/prompts.ts` (ChatKit prompt
content type). 
