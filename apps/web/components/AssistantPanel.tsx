"use client";

import type { ThreadContextScope } from "@/lib/bookmarks";
import { BookmarkSnapshotPanel } from "@/components/bookmarks/BookmarkSnapshotPanel";
import { routedMessage, runRouteStore, withAgentRoute } from "@/lib/agentRoute";
import { PanelLeftOpen, PanelRight, Minimize2 } from "lucide-react";
import { PrivacyPopover } from "@/components/PrivacyPopover";
import { ThreadNavigation, ThreadScopeHeader } from "@/components/bookmarks/ThreadScope";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { AssistantRuntimeProvider, ThreadListPrimitive, useAui, useAuiState } from "@assistant-ui/react";
import {
  unstable_createLangGraphStream,
  useLangGraphRuntime,
  type LangChainMessage,
  type UIMessage,
} from "@assistant-ui/react-langgraph";
import { History, Plus, X } from "lucide-react";
import { createAgentClient, AGENT_ASSISTANT_ID } from "@/lib/agentClient";
import { debugAgentStream } from "@/lib/debugAgentStream";
import { createThreadListAdapter } from "@/lib/threadListAdapter";
import { getOrCreateGuestUserId } from "@/lib/guestId";
import { ChatSurface } from "@/components/assistant-ui/ChatSurface";
import { ThreadListSidebar } from "@/components/assistant-ui/ThreadListSidebar";
import { SuggestionsWidget } from "@/components/assistant-ui/tool-ui";
import { TrialSearchChatBridge } from "@/components/assistant-ui/TrialSearchChatBridge";
import { withUserContext } from "@/lib/withUserContext";
import { IntakeFormModal } from "@/components/IntakeFormModal";
import { MatchProfileModal } from "@/components/MatchProfileModal";
import type { MatchProfile } from "@/components/MatchProfileModal";
import { matchProfileToSearchArgs } from "@/lib/matchProfile";
import { ClinicianModal } from "@/components/ClinicianModal";
import { TrialPanel } from "@/components/assistant-ui/TrialPanel";
import { PANEL_HEADER_BTN_LABELLED, PANEL_HEADER_LABEL, panelHeaderBtn } from "@/components/assistant-ui/TrialPanelShell";
import { useSwipeToDismiss } from "@/hooks/useSwipeToDismiss";
import { MobileDockContext, useTabCarousel, type MobileDockValue, type MobileTab, type TabActivity } from "@/components/MobileDock";
import { CHAT_DEFAULT_PERCENT, CHAT_PERCENT_STORAGE_KEY, PanelEdgeTab, PanelSplitter, clampChatPercent, setChatPercentAnimated } from "@/components/PanelSplitter";
import { ChatComposerFocusContext, ChatWidenContext, type ChatWiden, type FocusChatComposer } from "@/components/assistant-ui/chatLayoutContext";
import { CHAT_PADDING_X } from "@/components/assistant-ui/thread";
import { DictationAdapterContext, QUIET_FOCUS_ATTR } from "@/components/assistant-ui/AskInput";
import { CompactAppMenu } from "@/components/AppMenu";
import { useReducedMotion } from "motion/react";
import { LIQUID_COVER_MS, LiquidBridge, motionSlowFactor, type LiquidBridgeHandle, type LiquidInsets } from "@/components/LiquidBridge";

// Chat column title: same size as the Trial Panel's heading, but muted and
// translucent so it recedes into the (secondary) chat surface.
// Same look as the Trial Panel's header buttons (TrialPanelHeaderIcons): icon, plus a label once the column has room.
const CHAT_WINDOW_BTN =
  "inline-flex items-center gap-1.5 h-7 px-1.5 @[26rem]:pl-2 @[26rem]:pr-2.5 rounded-lg text-[0.8125rem] font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition-colors";
// The History drawers' close (desktop and mobile alike): the panels' header-button look, icon only.
const HISTORY_CLOSE_BTN = "-mr-1.5 inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition-colors";
const CHAT_WINDOW_LABEL = "hidden @[26rem]:inline";
const CHAT_TITLE_CLASS = "text-lg leading-7 font-semibold text-slate-400/70 dark:text-slate-500/80 select-none";

// The Search History drawer/sheet is a narrow side list: it keeps a fixed
// 24px inset instead of the panels' wider xl padding.
const HISTORY_PADDING_X = "px-6";
import {
  TrialSearchProvider,
  useTrialSearch,
  type TrialSearchPersistenceAdapter,
} from "@/contexts/TrialSearchContext";
import {
  fromPersistedTrialSearch,
  type PersistedTrialSearch,
  type TrialSearchState,
} from "@/lib/types/trialSearch";
import {
  PLACEHOLDER_INPUT,
  getGreetingForUser,
  getStarterPromptsForUser,
} from "@/lib/config";
import { toChatStarterPrompts } from "@/lib/types/prompts";
import { getScopedPrompts } from "@/lib/scopedPrompts";
import { useIsMobile } from "@/hooks/useIsMobile";
import { useIsCompactChat } from "@/hooks/useIsCompactChat";
import { Tooltip } from "@/components/ui/Tooltip";
import { INTAKE_STORAGE_KEY, type IntakeData } from "@/lib/types/intake";
import { WhisperDictationAdapter } from "@/lib/voiceDictationAdapters";

/**
 * Chat is the SECONDARY, collapsible surface (the Trial Panel is the
 * persistent main one — see AssistantPanelBody below). Its desktop "dual"
 * width is a user-resizable percentage of the row held in the `--chat-pct`
 * CSS variable on the stage (see PanelSplitter.tsx); on mobile Trials and
 * Chat are full-screen panes switched through a bottom dock (see MobileDock.tsx).
 */
const CHAT_WIDEN_PERCENT = 60;
type ChatActivity = TabActivity;
/** Matches the history sheet's `duration-200` exit animation. */
const SHEET_EXIT_MS = 200;

/**
 * Shared visual shell for the two independent cards that make up the
 * desktop "dual" layout — Trial Panel and Chat. Previously this styling
 * (rounded corners, border, background, shadow) lived on a single outer
 * wrapper around both columns (see the bottom of AssistantPanelBody's
 * render); now each column owns it directly so they read as two distinct
 * cards with a gap between them, rather than one card split by a border.
 */
const PANEL_CARD_BASE =
  "rounded-[28px] overflow-hidden border border-slate-200/70 dark:border-slate-700/60";
// Phones: each pane is edge-to-edge with no card chrome; it only turns into a
// rounded card mid-switch (radius set inline by useTabCarousel). Panes run
// to the top of the screen; the app menu lives in their titles (AppMenu.tsx).
// Tablets / narrow windows keep PANEL_CARD_CLASS panes under the full header.
const MOBILE_PANE_CLASS = "overflow-hidden bg-white dark:bg-[#181D26]";
const PANEL_CARD_CLASS = `${PANEL_CARD_BASE} bg-white dark:bg-[#181D26] shadow-[0_30px_70px_-24px_rgba(30,41,59,0.25)] dark:shadow-[0_30px_70px_-24px_rgba(0,0,0,0.6)]`;
// Chat while it sits beside the Trial Panel ("dual"): a quieter, flat
// surface so the results read as the primary panel and the (white)
// composer stands out. When Chat is the only surface it uses the primary
// look above.
// The glass vars tint the composer's GlassDock to this surface instead of white.
const PANEL_CARD_SECONDARY_CLASS = `${PANEL_CARD_BASE} bg-slate-50 dark:bg-slate-900/50 [--glass-tint:rgb(248_250_252/0.75)] [--glass-solid:#f8fafc] dark:[--glass-tint:rgb(9_15_33/0.75)] dark:[--glass-solid:rgb(9_15_33)]`;
// Half the gap between the two cards in "dual" (each card gives up this much).
const PANEL_GAP_HALF = "0.375rem";
// Splitter states on the stage (see PanelSplitter.tsx): no width transition
// while dragging (1:1 tracking; only the "release to collapse" dim fades),
// then a short, delay-free settle instead of the staggered mode choreography.
const SPLIT_CARD_CLASS =
  "group-data-[resizing]/stage:[transition:opacity_150ms_ease-out]! group-data-[settling]/stage:[transition:width_280ms_cubic-bezier(0.32,0.72,0,1),opacity_150ms_ease-out]!";

/**
 * === Apple-carousel-style dual/fullscreen transition — TUNING KNOBS ===
 * Switching between "dual" and either fullscreen mode no longer animates
 * width down to 0 on the disappearing card (that caused its box-shadow to
 * bunch up into a solid vertical bar as the card got squeezed — see the
 * card-splitting change above). Instead the disappearing card slides
 * fully out of the row via `transform: translateX()` + fades via
 * `opacity`, while the *other* (remaining/growing) card's `width`
 * transition kicks in slightly after — that stagger is what reads as a
 * deliberate, Apple-carousel-like overlap instead of two edges moving in
 * perfect, slightly robotic lockstep. See the Trial/Chat card blocks
 * below (search for PANEL_EXPAND_DELAY_MS) for where these are applied.
 *
 * - PANEL_TRANSITION_MS: duration of both the slide/fade and the width
 *   animation. Keep the two equal so they finish together despite the
 *   stagger below.
 * - PANEL_TRANSITION_EASE: shared easing curve for both.
 * - PANEL_EXPAND_DELAY_MS: how long the growing/shrinking card's WIDTH
 *   transition waits before starting, relative to the other card's
 *   slide/fade (which always starts at 0 delay). Bigger = more
 *   pronounced "the other card is already moving before this one
 *   reacts" overlap; 0 = both move in lockstep (no carousel feel); too
 *   large (beyond ~half of PANEL_TRANSITION_MS) starts to look like two
 *   separate, disconnected animations rather than one choreographed move.
 */
const PANEL_TRANSITION_MS = 440;
/**
 * Search History over the dual layout: the drawer floats in as a third card
 * while the two panels step back — a slight scale, Trials easing aside, each
 * dimmed within its own rounded corners (the page and the gap stay as they
 * are). iOS drawer curve. Reduced motion: fades only.
 */
const HISTORY_MS = 300;
const HISTORY_EASE = "cubic-bezier(0.32,0.72,0,1)";
const HISTORY_RECEDE_SCALE = 0.985;
const HISTORY_CARD_SHADOW =
  "shadow-[inset_0_1px_0_rgb(255_255_255/0.9),0_1px_2px_rgb(15_23_42/0.06),0_24px_60px_-12px_rgb(15_23_42/0.35)] dark:shadow-[inset_0_1px_0_rgb(255_255_255/0.06),0_1px_2px_rgb(0_0_0/0.4),0_24px_60px_-12px_rgb(0_0_0/0.7)]";
const HISTORY_TRIALS_SHIFT_PX = 8;
const historyRecede = (on: boolean, reduce: boolean | null, shiftPx = 0) =>
  reduce
    ? {}
    : {
        scale: on ? String(HISTORY_RECEDE_SCALE) : "1",
        translate: on && shiftPx ? `${shiftPx}px 0` : "0 0",
        // The whole card goes out of focus — its outline and shadow too — so
        // there's no crisp edge around blurred content (a backdrop blur inside
        // the card would stop dead at its border).
        filter: on ? `blur(${HISTORY_BLUR_PX}px)` : "blur(0px)",
      };
const HISTORY_BLUR_PX = 3;
const HISTORY_RECEDE_TRANSITION = `scale ${HISTORY_MS}ms ${HISTORY_EASE}, translate ${HISTORY_MS}ms ${HISTORY_EASE}, filter ${HISTORY_MS}ms ${HISTORY_EASE}`;
/** A duration that follows the slow-motion review switch (`--motion-slow`, see LiquidBridge.tsx). */
const slowMs = (ms: number) => `calc(${ms}ms * var(--motion-slow, 1))`;
const PANEL_TRANSITION_EASE = "cubic-bezier(0.32,0.72,0,1)";
const PANEL_EXPAND_DELAY_MS = 70;

/** A busy thread frees up when its run ends — LLM-driven runs can take ~20s. */
const BUSY_THREAD_SAVE_RETRY_MS = 1000;
const BUSY_THREAD_SAVE_RETRIES = 30;


/**
 * LangGraph-backed chat panel with personalized starter prompts and a
 * conversation sidebar backed by LangGraph Server thread storage — see
 * lib/threadListAdapter.ts.
 *
 * Talks to apps/agent through the same-origin /api/agent proxy (see
 * app/api/agent/[...path]/route.ts). Theme (dark/light) and font size are
 * handled entirely by the existing ColorSchemeContext / FontSizeContext
 * (both operate on <html>, independent of which chat UI is mounted), so no
 * extra wiring is needed here.
 */
export function AssistantPanel() {
  const client = useMemo(() => createAgentClient(), []);
  const isMobile = useIsMobile();
  const [intakeData, setIntakeData] = useState<IntakeData | null>(null);
  // Mirrors `intakeData` for `stream`'s withUserContext getter (see above),
  // which must read the *current* value without `stream` depending on
  // `intakeData` directly (that would recreate `stream`/`runtime` on every
  // intake change, tearing down the active run).
  const intakeDataRef = useRef<IntakeData | null>(null);
  intakeDataRef.current = intakeData;
  // Stable runtime slot identity owns the Panel state; the remote id only
  // selects its persistence endpoint. Assigning a new chat its remote id
  // must not discard edits made before its first message.
  const [activeThread, setActiveThread] = useState<{
    key?: string;
    remoteId?: string;
    trialState?: TrialSearchState;
    contextScope?: ThreadContextScope;
    error?: string;
  }>({});
  const { key: activeThreadKey, remoteId: activeRemoteId, trialState: hydratedTrialState } = activeThread;
  // True while TrialThreadSync is fetching the newly-selected thread's
  // Trial Panel state from the server — lets the Panel show a lightweight
  // skeleton instead of a stale previous-thread flash while the
  // `getState` round-trip is in flight. There is deliberately NO client
  // cache here (see TrialThreadSync below): every switch re-fetches from
  // the LangGraph checkpoint, which is the only authoritative source and
  // avoids an in-memory snapshot ever going stale relative to it.
  const [isHydratingTrialState, setIsHydratingTrialState] = useState(false);

  // Writes the current search straight into the thread's LangGraph
  // checkpoint (bypassing the "rides the next run" staging that
  // TrialSearchChatBridge uses for per-turn model context) so Panel-only
  // edits are never lost if the user switches threads without sending
  // another chat message (spec section 3).
  // Panel results usually land while their run is still finishing (e.g.
  // the reply/suggestions after a `trial_search`), when LangGraph rejects
  // state writes with 409 "Thread is busy" — retry until the run is done
  // instead of dropping the save.
  const persistenceAdapter = useMemo<TrialSearchPersistenceAdapter | undefined>(() => {
    if (!activeRemoteId || activeThread.contextScope || activeThread.error) return undefined;
    return {
      save: async (payload: PersistedTrialSearch, { signal }) => {
        for (let attempt = 0; ; attempt++) {
          try {
            await client.threads.updateState(activeRemoteId, {
              values: { activeTrialSearch: payload },
              signal,
            });
            return;
          } catch (error) {
            const busy = (error as { status?: number }).status === 409;
            if (!busy || attempt >= BUSY_THREAD_SAVE_RETRIES || signal.aborted) throw error;
            await new Promise((resolve) => setTimeout(resolve, BUSY_THREAD_SAVE_RETRY_MS));
          }
        }
      },
    };
  }, [client, activeRemoteId, activeThread.contextScope, activeThread.error]);

  // Whether the intake form (goal/role/tone) still needs to be shown —
  // shown on the first visit unless the matching entry point skips it. `null` means "not checked yet" (avoids a flash of the modal
  // before the initial localStorage read resolves).
  const [showIntakeModal, setShowIntakeModal] = useState<boolean | null>(null);

  useEffect(() => {
    const stored = window.localStorage.getItem(INTAKE_STORAGE_KEY);
    if (!stored) {
      setShowIntakeModal(new URLSearchParams(window.location.search).get("skip_intake") !== "1");
      return;
    }
    try {
      setIntakeData(JSON.parse(stored));
      setShowIntakeModal(false);
    } catch (error) {
      console.error("[AssistantPanel] Failed to parse intake data:", error);
      setShowIntakeModal(true);
    }
  }, []);

  // Re-show the intake form after a clinician exits clinician mode (Header's
  // banner dispatches this once it clears localStorage) so the user can
  // re-select a role.
  useEffect(() => {
    const handleClinicianModeExited = () => {
      setIntakeData(null);
      setShowIntakeModal(true);
    };
    window.addEventListener("clinician-mode-exited", handleClinicianModeExited);
    return () => window.removeEventListener("clinician-mode-exited", handleClinicianModeExited);
  }, []);

  const handleIntakeComplete = (data: IntakeData) => {
    setIntakeData(data);
    setShowIntakeModal(false);
    window.dispatchEvent(new CustomEvent("intake-role-updated"));
  };

  const greeting = getGreetingForUser(intakeData);
  const prompts = toChatStarterPrompts(getStarterPromptsForUser(intakeData));

  // Voice input is Whisper only: recorded, then transcribed (see voiceDictationAdapters.ts).
  const dictation = useMemo(() => new WhisperDictationAdapter(), []);

  const stream = useMemo(
    () =>
      withUserContext(
        withAgentRoute(debugAgentStream(unstable_createLangGraphStream({
          client,
          assistantId: AGENT_ASSISTANT_ID,
          // Use the native message tuple stream so streamed chunks and the
          // final reply share a stable ID with the attached suggestions UI.
          streamMode: ["messages-tuple", "updates", "custom"],
        }))),
        // Read from the ref (not the `intakeData` state var) so this getter
        // always sees the latest value without needing `stream` itself to
        // be recreated on every intake change — see withUserContext.ts.
        () =>
          intakeDataRef.current
            ? {
                role: intakeDataRef.current.role,
                intent: intakeDataRef.current.intent,
                response_style: intakeDataRef.current.response_style,
              }
            : null
      ),
    [client]
  );

  const threadListAdapter = useMemo(
    () => createThreadListAdapter(client, getOrCreateGuestUserId()),
    [client]
  );

  const runtime = useLangGraphRuntime({
    unstable_allowCancellation: true,
    unstable_threadListAdapter: threadListAdapter,
    stream,
    adapters: { dictation },
    // Generative UI: the agent's `suggestions_agent` node explicitly emits
    // a named `{ name: "suggestions", props }` UI message via
    // `typedUi(config).push(...)` (see apps/agent/src/nodes/suggestions.ts)
    // bound to the assistant message it follows up on — this registers the
    // React component that renders it wherever assistant-ui slots "data"
    // message parts in, no per-message wiring needed in thread.tsx.
    uiComponents: {
      renderers: { suggestions: SuggestionsWidget },
    },
    load: async (externalId) => {
      const state = await client.threads.getState<{
        messages: LangChainMessage[];
        ui?: UIMessage[];
      }>(externalId);
      return {
        messages: state.values.messages ?? [],
        uiMessages: state.values.ui ?? [],
        interrupts: state.tasks[0]?.interrupts,
      };
    },
  });

  return (
    <div className="relative flex flex-1 w-full h-full mx-auto max-w-7xl transition-colors">
      <AssistantRuntimeProvider runtime={runtime}>
        <DictationAdapterContext.Provider value={dictation}>
        <ThreadNavigation enabled={showIntakeModal !== null} />
        {showIntakeModal && (
          <IntakeFormModal onComplete={handleIntakeComplete} />
        )}
        <TrialThreadSync
          client={client}
          onThreadSwitch={(key, remoteId, trialState, contextScope, error) => {
            // TrialThreadSync follows the runtime's actual selection, including
            // New Chat, deletion and programmatic navigation. Its fetch generation
            // guard discards responses belonging to a previous selection.
            setActiveThread({ key, remoteId, trialState, contextScope, error });
          }}
          onRemoteIdAssigned={(key, remoteId) => {
            // Guard: ignore a late-arriving assignment for a thread key the
            // user has already switched away from.
            setActiveThread((current) =>
              current.key === key ? { ...current, remoteId } : current
            );
          }}
          onHydratingChange={setIsHydratingTrialState}
        />
          <TrialSearchProvider
            threadKey={activeThreadKey ?? "new"}
            initialState={hydratedTrialState}
            persistenceAdapter={persistenceAdapter}
            isHydrating={isHydratingTrialState}
          >
            <AssistantPanelBody
              activeThreadKey={activeThreadKey}
              contextScope={activeThread.contextScope}
              hydrationError={activeThread.error}
              isMobile={isMobile}
              greeting={greeting}
              prompts={prompts}
              intakeData={intakeData}
            />
          </TrialSearchProvider>
        </DictationAdapterContext.Provider>
      </AssistantRuntimeProvider>
    </div>
  );
}

/** Hydrates the actual runtime selection, including New Chat and deletion. */
function TrialThreadSync({
  client,
  onThreadSwitch,
  onRemoteIdAssigned,
  onHydratingChange,
}: {
  client: ReturnType<typeof createAgentClient>;
  onThreadSwitch: (
    key: string | undefined,
    remoteId: string | undefined,
    trialState: TrialSearchState | undefined,
    contextScope?: ThreadContextScope,
    error?: string
  ) => void;
  onRemoteIdAssigned: (key: string, remoteId: string) => void;
  onHydratingChange: (isHydrating: boolean) => void;
}) {
  const id = useAuiState((s) => s.optional.threadListItem?.id);
  const remoteId = useAuiState((s) => s.optional.threadListItem?.remoteId);

  const remoteIdRef = useRef(remoteId);
  remoteIdRef.current = remoteId;
  const onThreadSwitchRef = useRef(onThreadSwitch);
  onThreadSwitchRef.current = onThreadSwitch;
  const onRemoteIdAssignedRef = useRef(onRemoteIdAssigned);
  onRemoteIdAssignedRef.current = onRemoteIdAssigned;
  const onHydratingChangeRef = useRef(onHydratingChange);
  onHydratingChangeRef.current = onHydratingChange;

  // Fires only when `id` changes (i.e. a genuine thread switch) — reads
  // whatever `remoteId` happens to be current *at that moment* via the ref
  // above rather than depending on it directly, which is what keeps this
  // effect from re-running merely because `remoteId` gets assigned later
  // for the same thread (see `onRemoteIdAssigned` below for that case).
  const seqRef = useRef(0);
  useEffect(() => {
    const seq = ++seqRef.current;
    onHydratingChangeRef.current(false);
    if (!id) {
      onThreadSwitchRef.current(undefined, undefined, undefined);
      return;
    }
    const currentRemoteId = remoteIdRef.current;
    if (!currentRemoteId) {
      // Brand-new, not-yet-initialized thread — nothing to hydrate yet.
      onThreadSwitchRef.current(id, undefined, fromPersistedTrialSearch(undefined));
      return;
    }
    // Race guard (spec section 11): if the user switches threads again
    // before this resolves, only the *latest* fetch may hydrate the Trial
    // Panel — an older, now-stale response must never clobber the Panel
    // state of the thread the user is actually looking at.
    let cancelled = false;
    onHydratingChangeRef.current(true);
    client.threads
      .getState<{ activeTrialSearch?: PersistedTrialSearch; contextScope?: ThreadContextScope }>(currentRemoteId)
      .then((state) => {
        if (cancelled || seq !== seqRef.current) return;
        const scope = state.values.contextScope;
        const frozen = scope?.type === "bookmark_full_snapshot" || scope?.type === "bookmark_picked_snapshot";
        const trialState = fromPersistedTrialSearch(frozen ? undefined : state.values.activeTrialSearch);
        onHydratingChangeRef.current(false);
        onThreadSwitchRef.current(id, currentRemoteId, trialState, scope);
      })
      .catch((error) => {
        if (cancelled || seq !== seqRef.current) return;
        console.error("[TrialThreadSync] Failed to load trial state for thread:", error);
        onHydratingChangeRef.current(false);
        // Still switch the Provider to this thread (empty/idle state) so the
        // Panel doesn't keep showing a stale, different thread's search.
        onThreadSwitchRef.current(id, currentRemoteId, undefined, undefined, "Could not load this conversation’s trials. Reload to retry.");
      });
    return () => {
      cancelled = true;
    };
  }, [client, id]);

  // Fires when `remoteId` becomes available (or changes) for whatever `id`
  // is current — covers the "brand-new thread just got its first message,
  // so it now has a real server-side id" case. Does NOT re-hydrate or
  // remount anything; the Provider's live `search` state already reflects
  // reality, this just unlocks `persistenceAdapter` in the parent so the
  // next debounced-save effect run (which depends on `persistenceAdapter`,
  // see TrialSearchContext.tsx) can actually persist it.
  useEffect(() => {
    if (!id || !remoteId) return;
    onRemoteIdAssignedRef.current(id, remoteId);
  }, [id, remoteId]);

  return null;
}

function AssistantPanelBody({
  activeThreadKey,
  contextScope,
  hydrationError,
  isMobile,
  greeting,
  prompts,
  intakeData,
}: {
  activeThreadKey?: string;
  contextScope?: ThreadContextScope;
  hydrationError?: string;
  isMobile: boolean;
  greeting: string;
  prompts: ReturnType<typeof toChatStarterPrompts>;
  intakeData: IntakeData | null;
}) {
  const { panelOpen: trialPanelOpen, openPanel, isHydrating, search } = useTrialSearch();
  const runtimeKey = useAuiState((s) => s.optional.threadListItem?.id);
  const loading = isHydrating || runtimeKey !== activeThreadKey;
  const scope = !loading && contextScope && contextScope.type !== "trial_search" ? contextScope : undefined;

  // Unified desktop layout state (spec: Trial Panel + Chat default to a
  // side-by-side "dual" layout — the one desktop encourages. Chat is the
  // panel beside Trials: its header can minimize it ("trial-full": Chat folds
  // into the ask bar docked under Trials, an equally comfortable way to
  // browse). Chat alone ("chat-full") is allowed but not offered: it's reached
  // by dragging the splitter all the way, a wide table's widen button, or the
  // Education entry — matchCTA lands in "trial-full",
  // eduCTA lands directly in "chat-full", see the `open_chat`/`open_match`
  // URL params below). Deliberately a single enum rather than independent
  // booleans so "both fullscreen at once" is structurally unrepresentable.
  const [layoutMode, setLayoutMode] = useState<"dual" | "trial-full" | "chat-full">("dual");
  // Entering a bookmark-snapshot thread starts in "dual" so both its fixed
  // trial set and the chat are visible, instead of inheriting a stale
  // fullscreen mode from the previous thread; either panel can then be
  // taken fullscreen as usual.
  const isScoped = !!scope;
  useEffect(() => {
    if (isScoped) setLayoutMode("dual");
  }, [isScoped, activeThreadKey]);
  const showTrial = layoutMode !== "chat-full";
  const showChat = layoutMode !== "trial-full";
  const isTrialFullscreen = layoutMode === "trial-full";
  const isChatFullscreen = layoutMode === "chat-full";

  // User-resized Chat width in "dual" (percent of the row), persisted
  // across sessions. Written to the stage's `--chat-pct` imperatively so the
  // splitter can drive it per-frame without re-rendering this tree.
  const [chatPercent, setChatPercent] = useState<number | null>(null);
  useEffect(() => {
    const stored = Number(localStorage.getItem(CHAT_PERCENT_STORAGE_KEY));
    if (stored) setChatPercent(clampChatPercent(stored));
  }, []);
  const commitChatPercent = useCallback((value: number) => {
    setChatPercent(value);
    localStorage.setItem(CHAT_PERCENT_STORAGE_KEY, String(value));
  }, []);

  // Tracks the layoutMode from just before the current one, read DURING
  // render (the ref update in the effect below only lands after this
  // render commits) so the choreography math right after a layoutMode
  // change can still see "where we came from". Used to decide, per card,
  // whether IT is the one sliding off/onto screen for the transition
  // currently in flight — see trialSlidesThisTransition/
  // chatSlidesThisTransition below, and the width-transition-delay
  // comment where they're consumed. Without this, a card that's
  // sliding in while *also* needing to change width (e.g. Chat
  // reappearing from "trial-full" back into "dual", where it both
  // slides in AND shrinks from 100% back to its docked width) would
  // have its width change arrive on the same staggered delay as the
  // *other*, merely-resizing card — making the sliding-in card visibly
  // arrive at its old (wrong) width first, then resize afterwards
  // ("widens then narrows"). Synchronizing its width change with its
  // own slide (zero delay) instead fixes that.
  const prevLayoutModeRef = useRef(layoutMode);
  useEffect(() => {
    prevLayoutModeRef.current = layoutMode;
  }, [layoutMode]);
  const prevLayoutMode = prevLayoutModeRef.current;
  // Each card's width/transform/opacity transitions all share a single
  // per-transition delay, chosen so that whichever card is RECEDING
  // (sliding away to hide, or shrinking while staying visible) always
  // moves first at 0 delay, while whichever card is ARRIVING (sliding in
  // to reveal, or expanding while staying visible) waits
  // PANEL_EXPAND_DELAY_MS so it only starts once the receding card has
  // had a head start — "make room, then fill it", in BOTH directions.
  //
  // This used to be judged purely by "is this card the one that slides
  // for this transition" (always 0 delay) vs. "merely resizes" (always
  // delayed) — which happened to work for ENTERING a fullscreen mode
  // (dual → trial-full: Chat recedes/slides at 0, Trial arrives/expands
  // delayed — correct) but was backwards for RETURNING to dual
  // (trial-full → dual: Trial should recede/shrink FIRST at 0 delay so
  // Chat has room, then Chat arrives/slides in delayed — the old logic
  // instead gave Chat's slide-in 0 delay and Trial's shrink the delay,
  // so Chat visibly started arriving before Trial had even begun
  // shrinking). The booleans below instead key off which specific
  // fullscreen axis (trial-full vs. chat-full) is being entered/left,
  // independent of which card happens to be doing the sliding vs. the
  // resizing.
  const goingToTrialFull = layoutMode === "trial-full";
  const leavingTrialFull = prevLayoutMode === "trial-full"; // implies layoutMode is now "dual"
  const goingToChatFull = layoutMode === "chat-full";
  const leavingChatFull = prevLayoutMode === "chat-full"; // implies layoutMode is now "dual"
  // Trial Panel hides/shows (slides) on the chat-full axis, and
  // expands/shrinks (resizes, staying visible) on the trial-full axis.
  const trialDelay = goingToChatFull
    ? 0 // Trial is receding (hiding) — move first
    : leavingChatFull
    ? PANEL_EXPAND_DELAY_MS // Trial is arriving (showing) — wait for Chat to shrink first
    : goingToTrialFull
    ? PANEL_EXPAND_DELAY_MS // Trial is arriving (expanding) — wait for Chat to recede first
    : leavingTrialFull
    ? 0 // Trial is receding (shrinking) — move first
    : PANEL_EXPAND_DELAY_MS; // steady state; never visually observed
  // Chat is the mirror image: hides/shows (slides) on the trial-full
  // axis, expands/shrinks (resizes, staying visible) on the chat-full axis.
  const chatDelay = goingToTrialFull
    ? 0 // Chat is receding (hiding) — move first
    : leavingTrialFull
    ? PANEL_EXPAND_DELAY_MS // Chat is arriving (showing) — wait for Trial to shrink first
    : goingToChatFull
    ? PANEL_EXPAND_DELAY_MS // Chat is arriving (expanding) — wait for Trial to recede first
    : leavingChatFull
    ? 0 // Chat is receding (shrinking) — move first
    : PANEL_EXPAND_DELAY_MS; // steady state; never visually observed

  // Search History is a left-anchored drawer, independent of layoutMode:
  // in "dual" it's an inline column that pushes Chat into an icon rail
  // (Trial Panel keeps its width); in either fullscreen mode there's only
  // one panel on screen, so it floats as a scrim+overlay instead.
  const [historyOpen, setHistoryOpen] = useState(false);
  useEffect(() => {
    if (!historyOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setHistoryOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [historyOpen]);

  // Mobile: Trials and Chat are two full-screen panes switched through the
  // bottom dock (Ask pill / round buttons beside the start-form CTA and the
  // composer — tap, or drag sideways to scrub); Search History is a left
  // drawer opened from either pane's header.
  const [mobileTab, setMobileTab] = useState<MobileTab>("trials");
  const [mobileSheet, setMobileSheet] = useState<"history" | null>(null);
  // Phone (edge-to-edge panes) vs. tablet (card panes, full header) within the mobile layout.
  const compact = useIsCompactChat();
  const fullBleed = isMobile && compact;
  const mobilePaneClass = fullBleed ? MOBILE_PANE_CLASS : PANEL_CARD_CLASS;
  const carousel = useTabCarousel(isMobile, mobileTab, setMobileTab, { cardAtRest: !fullBleed });
  const swipeStageRef = useRef<HTMLDivElement>(null);
  // Wide chat content (tables) can ask for room: first widen the docked
  // column to CHAT_WIDEN_PERCENT, then — if it's already that wide (or the
  // screen can't fit it) — go fullscreen.
  const effectiveChatPercent = chatPercent ?? CHAT_DEFAULT_PERCENT;
  const chatWiden = useMemo<ChatWiden | null>(() => {
    if (isMobile || layoutMode === "chat-full") return null;
    const goFullscreen = () => setLayoutMode("chat-full");
    if (layoutMode !== "dual" || effectiveChatPercent >= CHAT_WIDEN_PERCENT - 0.5) return { action: "fullscreen", widen: goFullscreen };
    return {
      action: "widen",
      widen: () => {
        const stage = swipeStageRef.current;
        if (!stage) return;
        const applied = setChatPercentAnimated(stage, CHAT_WIDEN_PERCENT);
        if (applied <= effectiveChatPercent + 0.5) return goFullscreen();
        commitChatPercent(applied);
      },
    };
  }, [isMobile, layoutMode, effectiveChatPercent, commitChatPercent]);
  useLayoutEffect(() => {
    if (chatPercent !== null) swipeStageRef.current?.style.setProperty("--chat-pct", String(chatPercent));
  }, [chatPercent]);
  const historyDrawerRef = useRef<HTMLDivElement>(null);
  const historyScrimRef = useRef<HTMLDivElement>(null);
  const closeMobileSheet = useCallback(() => setMobileSheet(null), []);
  // Button/scrim/programmatic closes slide the drawer out (mirror of how it
  // came in) before unmounting; swipe closes already did that themselves.
  const [sheetClosing, setSheetClosing] = useState(false);
  const sheetCloseTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const dismissMobileSheet = useCallback(() => {
    clearTimeout(sheetCloseTimer.current);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return setMobileSheet(null);
    setSheetClosing(true);
    sheetCloseTimer.current = setTimeout(() => setMobileSheet(null), SHEET_EXIT_MS);
  }, []);
  useEffect(() => {
    if (!mobileSheet) setSheetClosing(false);
  }, [mobileSheet]);
  const openMobileSheet = useCallback((sheet: "history") => {
    clearTimeout(sheetCloseTimer.current);
    setSheetClosing(false);
    setMobileSheet(sheet);
  }, []);
  useEffect(() => () => clearTimeout(sheetCloseTimer.current), []);
  useSwipeToDismiss(historyDrawerRef, isMobile && mobileSheet === "history", closeMobileSheet, {
    direction: "left",
    waitForExit: true,
    fadeRef: historyScrimRef,
  });
  const toggleHistory = () =>
    isMobile ? (mobileSheet === "history" ? dismissMobileSheet() : openMobileSheet("history")) : setHistoryOpen((v) => !v);
  // Chat activity while Chat is out of view (mobile: Trials tab; desktop:
  // "trial-full"): "running" while a reply streams, "unread" once it
  // finished unseen; cleared on showing Chat or switching threads. Drives the
  // desktop Chat edge tab and the mobile Chat tab's dot.
  // Trial Panel searches (the "panel_search" route) only add a templated
  // "I found N trials" line to Chat while the results land in the list the
  // user is already looking at — so they never mark Chat as busy or unread.
  const runRoute = useSyncExternalStore(runRouteStore.subscribe, runRouteStore.get, () => undefined);
  const quietRun = runRoute === "panel_search";
  const chatRunning = useAuiState((s) => s.thread.isRunning);
  const chatInView = isMobile ? mobileTab === "chat" : layoutMode !== "trial-full";
  const [chatUnread, setChatUnread] = useState(false);
  const wasChatRunningRef = useRef(chatRunning);
  useEffect(() => {
    const finished = wasChatRunningRef.current && !chatRunning;
    wasChatRunningRef.current = chatRunning;
    if (finished && !chatInView && runRouteStore.get() !== "panel_search") setChatUnread(true);
  }, [chatRunning, chatInView]);
  useEffect(() => {
    if (chatInView) setChatUnread(false);
  }, [chatInView]);
  useEffect(() => {
    setChatUnread(false);
  }, [activeThreadKey]);
  const chatActivity: ChatActivity = chatInView ? null : chatRunning && !quietRun ? "running" : chatUnread ? "unread" : null;
  // Mirror for the mobile Trials tab: results updating / landed while the
  // user is on Chat (e.g. a search the chat just ran).
  const trialsInView = !isMobile || mobileTab === "trials";
  const trialsSearching = search.status === "searching" || search.status === "loading-more";
  const [trialsUnseen, setTrialsUnseen] = useState(false);
  // Chat-run searches can land straight in "success" (no "searching" step),
  // so watch the result set itself: a new search id or a fresh "success".
  // Thread switches / hydration replace the set too, but aren't news.
  const lastResultSetRef = useRef({ thread: activeThreadKey, id: search.id, status: search.status });
  useEffect(() => {
    const prev = lastResultSetRef.current;
    lastResultSetRef.current = { thread: activeThreadKey, id: search.id, status: search.status };
    if (loading || prev.thread !== activeThreadKey || trialsInView || search.status !== "success") return;
    if (prev.id !== search.id || prev.status !== "success") setTrialsUnseen(true);
  }, [activeThreadKey, loading, search.id, search.status, trialsInView]);
  useEffect(() => {
    if (trialsInView) setTrialsUnseen(false);
  }, [trialsInView]);
  useEffect(() => {
    setTrialsUnseen(false);
  }, [activeThreadKey]);
  const trialsActivity: TabActivity = trialsInView ? null : trialsSearching ? "running" : trialsUnseen ? "unread" : null;
  const { go: goMobileTab, dragHandlers: dockDragHandlers } = carousel;
  const chatCardRef = carousel.chatRef;
  // Focus inside the click: iOS only raises the keyboard for a synchronous
  // focus(), and the card being mid-slide doesn't stop it taking focus.
  const focusComposerInput = useCallback(() => {
    const input = chatCardRef.current?.querySelector<HTMLTextAreaElement>("textarea");
    if (!input) return;
    input.focus({ preventScroll: true });
    const end = input.value.length;
    input.setSelectionRange(end, end);
  }, [chatCardRef]);
  // Hiding / showing Chat beside Trials is a liquid morph between the Chat
  // card and the ask bar docked under Trials (see LiquidBridge.tsx).
  const liquidRef = useRef<LiquidBridgeHandle>(null);
  const reduceMotion = useReducedMotion();
  // Panes step back behind the History drawer: desktop dual, and tablets
  // (card panes — phones frost the whole screen with the drawer's scrim).
  const historyOverDual =
    (!isMobile && layoutMode === "dual" && historyOpen) ||
    (isMobile && !fullBleed && mobileSheet === "history" && !sheetClosing);
  const trialsCardRef = carousel.trialsRef;
  const stageInsets = useCallback((el: Element): LiquidInsets | null => {
    const stage = swipeStageRef.current;
    if (!stage) return null;
    const s = stage.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    return { top: r.top - s.top, right: s.right - r.right, bottom: s.bottom - r.bottom, left: r.left - s.left };
  }, []);
  // The ask bar on show under Trials: the list's, the open details sheet's
  // (later in the DOM, `inert` while closed), or the start form's lone Chat button.
  const findAskAnchor = useCallback(
    () =>
      Array.from(trialsCardRef.current?.querySelectorAll<HTMLElement>("[data-ask-anchor]") ?? [])
        .reverse()
        .find((el) => !el.closest("[inert]") && !el.parentElement?.closest("[data-ask-anchor]") && el.offsetWidth > 0),
    [trialsCardRef]
  );
  // The ask bar unmounts with the switch to "dual", so note where it was first.
  const askBarBoxRef = useRef<LiquidInsets | null>(null);
  const showChatBeside = useCallback(() => {
    const anchor = findAskAnchor();
    askBarBoxRef.current = anchor ? stageInsets(anchor) : null;
    setLayoutMode("dual");
  }, [findAskAnchor, stageInsets]);
  const liquidPrevModeRef = useRef(layoutMode);
  useLayoutEffect(() => {
    const prev = liquidPrevModeRef.current;
    liquidPrevModeRef.current = layoutMode;
    const askBarBox = askBarBoxRef.current;
    askBarBoxRef.current = null;
    const stage = swipeStageRef.current;
    const liquid = liquidRef.current;
    const chatCard = chatCardRef.current;
    const trialsCard = trialsCardRef.current;
    if (!stage || prev === layoutMode) return;
    const settle = () => {
      delete stage.dataset.liquid;
    };
    // Don't strand keyboard focus in the hidden Chat (or drop it with the
    // unmounted "Hide chat" button): hand it to the ask bar's way back.
    const focused = document.activeElement;
    if (layoutMode === "trial-full" && (focused === document.body || chatCard?.contains(focused))) {
      const anchor = findAskAnchor();
      (anchor?.matches("button") ? anchor : anchor?.querySelector("button"))?.focus({ preventScroll: true });
    }
    const chatBox = chatCard && stageInsets(chatCard);
    if (!liquid || !chatBox || !trialsCard || reduceMotion) {
      liquid?.cancel();
      return settle();
    }
    if (prev === "trial-full" && layoutMode === "dual" && askBarBox) {
      stage.dataset.liquid = "expand";
      liquid.expand(askBarBox, chatBox, settle);
    } else if (prev === "dual" && layoutMode === "trial-full") {
      // Where the ask bar will rest once Trials has widened: lay the card
      // out at its final width for the measurement, then put its width
      // transition back where it started.
      const { transition, width } = trialsCard.style;
      const startWidth = getComputedStyle(trialsCard).width;
      trialsCard.style.transition = "none";
      const anchor = findAskAnchor();
      const askBarAtRest = anchor ? stageInsets(anchor) : null;
      trialsCard.style.width = startWidth;
      void trialsCard.offsetWidth;
      trialsCard.style.transition = transition;
      trialsCard.style.width = width;
      if (!askBarAtRest) {
        liquid.cancel();
        return settle();
      }
      // The real ask bar stays hidden until the droplet lands on it.
      stage.dataset.liquid = "collapse";
      liquid.collapse(chatBox, askBarAtRest, settle);
    } else {
      liquid.cancel();
      settle();
    }
  }, [layoutMode, reduceMotion, stageInsets, findAskAnchor, chatCardRef, trialsCardRef]);
  useEffect(() => {
    const stage = swipeStageRef.current;
    if (!stage) return;
    const slow = motionSlowFactor();
    if (slow !== 1) stage.style.setProperty("--motion-slow", String(slow));
    // The droplet layer only exists on desktop; don't leave its veil behind.
    return () => {
      delete stage.dataset.liquid;
    };
  }, [isMobile]);
  // A question sent while Chat is out of view (mobile Trials tab, desktop
  // "trial-full") brings Chat forward once there's something to read — the
  // first words of the answer — not the moment it's sent; until then the ask
  // box shows it's working. If the run turns out to be a trial search, the
  // results land in the list the user is already looking at, so Chat stays
  // put (its button shows the new reply). See ChatRevealWatcher.
  const aui = useAui();
  const [revealSince, setRevealSince] = useState<number | null>(null);
  const requestChatReveal = useCallback(() => {
    if (!chatInView) setRevealSince(aui.thread.getState().messages.length);
  }, [chatInView, aui]);
  useEffect(() => {
    if (chatInView) setRevealSince(null);
  }, [chatInView]);
  useEffect(() => {
    setRevealSince(null);
  }, [activeThreadKey]);
  // One ask box on screen at a time: while Trials and Chat aren't side by
  // side (mobile, desktop "trial-full") the Trials list docks its own ask
  // box + Chat button; asking from it brings Chat forward with the answer.
  const trialsDraftRef = useRef("");
  const mobileDock = useMemo<MobileDockValue | null>(() => {
    if (isMobile) return { go: goMobileTab, dragHandlers: dockDragHandlers, chatActivity, trialsActivity, draftRef: trialsDraftRef, revealForAnswer: requestChatReveal };
    if (layoutMode !== "trial-full") return null;
    return {
      go: (tab) => {
        if (tab !== "chat") return;
        focusComposerInput();
        showChatBeside();
      },
      chatActivity,
      trialsActivity: null,
      draftRef: trialsDraftRef,
      revealForAnswer: requestChatReveal,
    };
  }, [isMobile, layoutMode, goMobileTab, dockDragHandlers, chatActivity, trialsActivity, focusComposerInput, showChatBeside, requestChatReveal]);
  // Once Chat docks beside Trials (rotating an iPad to landscape, leaving
  // "trial-full"), the Trials ask box goes away: carry its unsent draft
  // over to the composer, which is now the one ask box.
  const dockActive = mobileDock !== null;
  const wasDockActiveRef = useRef(dockActive);
  // Pinning a trial ("Ask my own question") only scopes the next question:
  // put the caret in whichever ask box is on screen — the one under Trials,
  // else the composer beside it. Chat itself only comes forward on send.
  const focusAskBox = useCallback(() => {
    const dockInput = dockActive ? findAskAnchor()?.querySelector<HTMLTextAreaElement>("textarea") : null;
    if (dockInput) {
      dockInput.dataset[QUIET_FOCUS_ATTR] = "1";
      dockInput.focus({ preventScroll: true });
    } else if (!isMobile && layoutMode === "dual") focusComposerInput();
  }, [dockActive, findAskAnchor, isMobile, layoutMode, focusComposerInput]);

  // Brings Chat into view whether we're on mobile or in desktop
  // "trial-full" — once an answer has started (see `requestChatReveal`).
  const openChatForRun = () => {
    if (isMobile) setMobileTab("chat");
    else if (isTrialFullscreen) showChatBeside();
  };
  const viewTrials = () => {
    openPanel();
    if (isMobile) setMobileTab("trials");
  };

  // Trial Panel is now the persistent main surface — ensure it's
  // marked open as soon as this thread's state is ready, rather than
  // relying on the user to open it (it has no collapse control anymore;
  // see TrialPanel.tsx). The bookmark-"scope" snapshot view still owns
  // its own open/close behavior via the same `trialPanelOpen` flag.
  useEffect(() => {
    if (!loading && !scope) openPanel();
  }, [loading, scope, openPanel]);

  // "Screen a patient" modal is still reachable via the homepage's
  // direct matching entry point (the `open_match=1` URL param handled
  // below) even though the standalone "Find matching trials" CTA button
  // has been removed from the floating controls (spec: structured search
  // via the Trial Panel is now the primary path).
  useEffect(() => {
    const was = wasDockActiveRef.current;
    wasDockActiveRef.current = dockActive;
    if (!was || dockActive) return;
    const draft = trialsDraftRef.current.trim();
    trialsDraftRef.current = "";
    if (draft && !aui.composer.getState().text.trim()) aui.composer.setText(draft);
  }, [dockActive, aui]);
  const focusChatComposer = useMemo<FocusChatComposer | null>(() => {
    if (isMobile || layoutMode !== "dual") return null;
    return (prefill) => {
      if (prefill && !aui.composer.getState().text.trim()) aui.composer.setText(prefill);
      focusComposerInput();
      // setText lands on the next render; put the caret after it then.
      if (prefill) requestAnimationFrame(focusComposerInput);
    };
  }, [isMobile, layoutMode, aui, focusComposerInput]);
  const [showMatchModal, setShowMatchModal] = useState(false);
  const [showClinicianModal, setShowClinicianModal] = useState(false);
  const isClinician = intakeData?.role === "clinician";

  // "Find Your Match"/clinician pre-screen compose a search and send it
  // through Chat (the LLM interprets the free text into criteria). Like any
  // search, the results land in the Trials list, so Chat isn't brought
  // forward for it; its reply waits behind the Chat button.
  const openedSnapshotRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (scope && !isMobile && openedSnapshotRef.current !== activeThreadKey) {
      openedSnapshotRef.current = activeThreadKey;
      openPanel();
    }
  }, [scope, isMobile, activeThreadKey, openPanel]);
  // Preserve the homepage's direct matching entry point without reopening it
  // when the thread URL changes. Scope hydration must finish first. Also
  // handles the Education CTA's `open_chat=1` — lands directly in
  // "chat-full" (desktop) / the Chat tab (mobile) instead of the default
  // dual layout.
  const entryHandled = useRef(false);
  useEffect(() => {
    if (loading || entryHandled.current) return;
    entryHandled.current = true;
    const url = new URL(window.location.href);
    if (url.searchParams.get("open_match") === "1" && !scope) {
      // The homepage's "find a trial" entry lands on Trials alone (Chat
      // folded into the docked ask bar) — the list is what they came for.
      openPanel();
      if (!isMobile) setLayoutMode("trial-full");
      if (isClinician) setShowClinicianModal(true);
      else setShowMatchModal(true);
    } else if (url.searchParams.get("open_chat") === "1" && !scope) {
      if (isMobile) setMobileTab("chat");
      else setLayoutMode("chat-full");
    }
    url.searchParams.delete("open_match");
    url.searchParams.delete("open_chat");
    url.searchParams.delete("skip_intake");
    window.history.replaceState(window.history.state, "", url);
  }, [loading, scope, isClinician, isMobile, openPanel]);

  // Trial Panel content: this is now the persistent MAIN surface (not a
  // collapsible docked column), so it's rendered in-flow for both desktop
  // and mobile — see the single "main" wrapper below (no more separate
  // docked-column vs. mobile-sheet branches for it). The non-scope case
  // (plain `<TrialPanel>`) is rendered directly in JSX below instead of
  // here, since it needs the header icon row passed in as a prop.
  const panel = loading ? <p role="status" className="p-6 text-sm text-slate-500">Loading conversation trials…</p>
    : hydrationError ? <p role="alert" className="p-6 text-sm text-red-600">{hydrationError}</p>
    : scope ? (trialPanelOpen ? (
        <BookmarkSnapshotPanel
          key={activeThreadKey}
          scope={scope}
          // Same New Search / Search History icon row as the main Trial
          // Panel's header (see TrialPanelHeaderIcons below) — a bookmark
          // snapshot is still just another Trial Panel view, so it
          // shouldn't lose access to those controls.
          onAsk={requestChatReveal}
          headerActions={
            <TrialPanelHeaderIcons historyOpen={isMobile ? mobileSheet === "history" : historyOpen} onToggleHistory={toggleHistory} />
          }
        />
      ) : null)
    : null;

  return (
    <>
      {/*
         * Trial Panel — now the persistent MAIN surface (structured
         * search/filters are the primary way to find trials; chat is
         * secondary by default — see `layoutMode` above). Hidden entirely
         * only in "chat-full". The New Search / Search History icon row
         * lives in its own header (passed as `headerActions`); it has no
         * window controls of its own — those live on the Chat card.
         */}
      <MobileDockContext.Provider value={mobileDock}>
      <ChatComposerFocusContext.Provider value={focusChatComposer}>
      <div ref={swipeStageRef} className={`group/stage relative flex-1 min-w-0 h-full ${fullBleed ? "overflow-hidden" : ""}`}>
        {(() => {
          // Trial Panel card. Positioned absolutely (rather than a flex
          // child) so its width and its visibility-driven slide/fade can
          // animate independently of the Chat card — see the
          // PANEL_TRANSITION_* constants above for the choreography.
          // Mobile always gets the full width/left:0 — it's one of two
          // full-screen tabs there, animated by useTabCarousel.
          const trialHidden = !isMobile && !showTrial; // only in "chat-full"
          const trialWidth = !isMobile && layoutMode === "dual" ? `calc(100% - var(--chat-pct, 36) * 1% - ${PANEL_GAP_HALF})` : "100%";
          // Search History still squeezes in from the LEFT of the Trial
          // Panel card specifically when this card is the sole fullscreen
          // surface ("trial-full") — it lives inside this card's own flex
          // row (rather than a row-level column), so the card's own width
          // stays a clean percentage; the squeeze is purely an internal
          // flex split and never affects the outer row's positioning.
          const historySqueeze = !isMobile && historyOpen && layoutMode === "trial-full";
          return (
            // Outer slide layer: always spans the row's FULL width (not
            // the card's own, narrower target width), so its
            // `translateX(±100%)` is resolved against that same full
            // width — i.e. exactly the row's own edge-to-edge span —
            // which is what makes the card visibly keep sliding for the
            // ENTIRE transition duration instead of disappearing early
            // (see the ancestor page's own overflow-hidden, several
            // levels up, for where the slide actually gets clipped —
            // intentionally NOT this row, so the card travels all the
            // way to the real viewport/page edge instead of stopping at
            // this row's own narrow bounds).
            //
            // This outer wrapper is ALWAYS `pointer-events: none` — even
            // while fully visible — because it spans the row's full
            // width (so its translateX basis lines up with the slide
            // distance), which is wider than the actual visible card
            // sitting inside it. Without this, the empty portion of its
            // bounding box (the part NOT covered by the inner card, e.g.
            // the space to the right of a narrower Trial card in "dual")
            // would silently swallow clicks meant for whatever sits
            // beneath/beside it — which is exactly what broke the Trial
            // Panel's own fullscreen button: Chat's full-width outer
            // wrapper (z-10, rendered after Trial in DOM order) was
            // pointer-events:auto across the ENTIRE row whenever Chat
            // was visible (i.e. in "dual"), including over the Trial
            // card's left-hand header where that button lives. Real
            // hit-testing is delegated entirely to the inner card below,
            // which is sized to its own actual visible bounds.
            <div
              className="absolute inset-y-0 left-0 w-full pointer-events-none"
              aria-hidden={trialHidden}
              style={{
                zIndex: 0,
                transform: trialHidden ? "translateX(-100%)" : "translateX(0)",
                opacity: trialHidden ? 0 : 1,
                transition: [
                  `transform ${slowMs(PANEL_TRANSITION_MS)} ${PANEL_TRANSITION_EASE} ${slowMs(trialDelay)}`,
                  `opacity ${slowMs(PANEL_TRANSITION_MS)} ${PANEL_TRANSITION_EASE} ${slowMs(trialDelay)}`,
                ].join(", "),
              }}
            >
              <div
                ref={carousel.trialsRef}
                data-panel-card
                className={`${isMobile ? mobilePaneClass : `${PANEL_CARD_CLASS} ${SPLIT_CARD_CLASS}`} group-data-[collapse=trial]/stage:opacity-50 absolute inset-y-0 left-0 flex flex-col`}
                style={{
                  width: trialWidth,
                  pointerEvents: trialHidden ? "none" : "auto",
                  ...historyRecede(historyOverDual, reduceMotion, HISTORY_TRIALS_SHIFT_PX),
                  transition: `width ${slowMs(PANEL_TRANSITION_MS)} ${PANEL_TRANSITION_EASE} ${slowMs(trialDelay)}, ${HISTORY_RECEDE_TRANSITION}`,
                }}
              >
              <HistoryDim on={historyOverDual} />
              <div className="relative flex flex-1 min-h-0">
                <div
                  className={`hidden lg:flex lg:flex-col shrink-0 overflow-hidden transition-[width] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] ${
                    historySqueeze ? "border-r border-slate-200/70 dark:border-slate-700/60" : ""
                  }`}
                  style={{ width: historySqueeze ? "18rem" : "0" }}
                >
                  <SearchHistoryPanelContent onClose={() => setHistoryOpen(false)} />
                </div>
                <div className="relative flex-1 min-w-0 flex flex-col">
                  {!scope ? (
                    <TrialPanel
                      onAsk={requestChatReveal}
                      onScope={focusAskBox}
                      headerActions={
                        <TrialPanelHeaderIcons historyOpen={isMobile ? mobileSheet === "history" : historyOpen} onToggleHistory={toggleHistory} />
                      }
                    />
                  ) : (
                    panel
                  )}
                  {!loading && !hydrationError && scope && !trialPanelOpen && (
                    <div className="absolute top-4 right-4 z-20">
                      <Tooltip label="View this conversation's trials">
                        <button onClick={openPanel} aria-label="Open conversation trials" className="flex items-center gap-2 h-10 px-4 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-600 dark:text-slate-300">
                          <PanelRight className="h-4 w-4" />
                          Trials {scope.trialIds.length}
                        </button>
                      </Tooltip>
                    </div>
                  )}
                </div>
              </div>
              </div>
            </div>
          );
        })()}

        {(() => {
          // Chat card. Mirrors the Trial card above (absolute, independent
          // width + slide/fade animation). Always mounted regardless of
          // layoutMode — even while fully slid-out and faded in
          // "trial-full" — so ChatSurface's internal state (scroll
          // position, in-flight stream, composer draft) never resets;
          // only its visibility is toggled via transform/opacity/
          // pointer-events, never via unmounting.
          // New Search / Search History controls only appear in its header
          // once Chat IS the main panel (chat-full) — while merely docked
          // in "dual", History is already reachable from the Trial Panel's
          // own header (shared `historyOpen` state), so repeating it here
          // would be redundant.
          const chatHidden = !isMobile && !showChat;
          // Hidden ("trial-full") keeps the docked box: the card never slides
          // away, it folds into the ask bar under Trials and swells back
          // out of it (see LiquidBridge.tsx), so it has to sit where it lands.
          const chatDocked = !isMobile && layoutMode !== "chat-full";
          const chatWidth = chatDocked ? `calc(var(--chat-pct, 36) * 1% - ${PANEL_GAP_HALF})` : "100%";
          // Search History squeezes in from the left of the Chat card
          // specifically when Chat is the sole fullscreen surface
          // ("chat-full") — same internal-flex-row approach as the Trial
          // Panel card above, instead of a row-level column.
          const historySqueeze = !isMobile && historyOpen && layoutMode === "chat-full";
          return (
            // Mirrors the Trial card's outer-slide-layer/inner-anchored-
            // card split above (full-width outer layer for a correct
            // slide distance, always pointer-events:none; the inner,
            // actually-visible card owns real pointer-events and width) —
            // see that comment for the full rationale, including why
            // this fixes a real click-blocking bug when this card used
            // to be pointer-events:auto across its own full-width
            // wrapper.
            <div
              // While the droplet swells into the card it stays veiled; the droplet's landing lifts the veil.
              className="absolute inset-y-0 right-0 w-full flex flex-col pointer-events-none group-data-[liquid=expand]/stage:opacity-0!"
              aria-hidden={chatHidden}
              style={{
                zIndex: 10,
                opacity: chatHidden ? 0 : 1,
                // Hiding: stay until the droplet has covered the card, then drop out under it.
                transition: reduceMotion ? "opacity 200ms ease" : chatHidden ? `opacity 0s linear ${slowMs(LIQUID_COVER_MS)}` : "none",
              }}
            >
              <div
                ref={carousel.chatRef}
                data-panel-card
                className={`${isMobile ? mobilePaneClass : `${chatDocked ? PANEL_CARD_SECONDARY_CLASS : PANEL_CARD_CLASS} ${SPLIT_CARD_CLASS}`} group-data-[collapse=chat]/stage:opacity-50 absolute inset-y-0 right-0 flex flex-col`}
                style={{
                  width: chatWidth,
                  pointerEvents: chatHidden ? "none" : "auto",
                  transition: [
                    `width ${slowMs(PANEL_TRANSITION_MS)} ${PANEL_TRANSITION_EASE} ${slowMs(chatDelay)}`,
                    `background-color ${slowMs(PANEL_TRANSITION_MS)} ${PANEL_TRANSITION_EASE}`,
                    `box-shadow ${slowMs(PANEL_TRANSITION_MS)} ${PANEL_TRANSITION_EASE}`,
                    HISTORY_RECEDE_TRANSITION,
                  ].join(", "),
                  ...historyRecede(historyOverDual, reduceMotion),
                }}
              >
              <HistoryDim on={historyOverDual} />
              <div className="relative flex flex-1 min-h-0">
                <div
                  className={`hidden lg:flex lg:flex-col shrink-0 overflow-hidden transition-[width] duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] ${
                    historySqueeze ? "border-r border-slate-200/70 dark:border-slate-700/60" : ""
                  }`}
                  style={{ width: historySqueeze ? "18rem" : "0" }}
                >
                  <SearchHistoryPanelContent onClose={() => setHistoryOpen(false)} />
                </div>
                {/* `@container` lets the header share the thread's width-based
                    horizontal inset (CHAT_PADDING_X). */}
                <div role="region" aria-label="Ask TrialChat" className="@container relative flex flex-1 min-h-0 flex-col">
                  <div className={`flex items-center justify-between gap-3 shrink-0 pt-4 lg:pt-6 ${scope ? "mb-2" : ""} ${CHAT_PADDING_X}`}>
                    <div className="flex items-center gap-2.5 min-w-0">
                      <CompactAppMenu />
                      <span className="flex items-center min-w-0">
                        <span aria-hidden className={CHAT_TITLE_CLASS}>Ask TrialChat</span>
                        <PrivacyPopover />
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      {isMobile && <TrialPanelHeaderIcons historyOpen={mobileSheet === "history"} onToggleHistory={toggleHistory} />}
                      {!isMobile && isChatFullscreen && (
                        <>
                          <TrialPanelHeaderIcons historyOpen={historyOpen} onToggleHistory={toggleHistory} />
                          <span aria-hidden className="mx-1 h-4 w-px bg-slate-200 dark:bg-slate-700" />
                        </>
                      )}
                      {/* The one window control, on Chat only: minimize it into the
                          ask bar under Trials. Chat on its own is allowed, not offered
                          — drag the splitter all the way, or widen a table (see
                          `chatWiden`) — so there it only needs the way back. */}
                      {!isMobile && layoutMode === "dual" && <Tooltip label="Minimize chat">
                        <button onClick={() => setLayoutMode("trial-full")} aria-label="Minimize chat" className={CHAT_WINDOW_BTN}>
                          <Minimize2 className="w-4 h-4" strokeWidth={2} />
                          <span className={CHAT_WINDOW_LABEL}>Minimize</span>
                        </button>
                      </Tooltip>}
                      {!isMobile && isChatFullscreen && <Tooltip label="Show trials">
                        <button onClick={() => setLayoutMode("dual")} aria-label="Show trials" className={CHAT_WINDOW_BTN}>
                          <PanelLeftOpen className="w-4 h-4" strokeWidth={2} />
                          <span className={CHAT_WINDOW_LABEL}>Show trials</span>
                        </button>
                      </Tooltip>}
                    </div>
                  </div>
                  {scope && <ThreadScopeHeader key={activeThreadKey} scope={scope} onViewTrials={viewTrials} />}
                  {loading ? <p role="status" className="m-auto text-sm text-slate-500">Loading conversation…</p> : hydrationError ? <div role="alert" className="m-auto p-6 text-sm text-red-600">{hydrationError}<button className="ml-2 underline" onClick={() => window.location.reload()}>Reload</button></div> : <ChatWidenContext.Provider value={chatWiden}><ChatSurface
                    isScoped={!!scope}
                    placeholder={scope ? "Ask about these trials…" : PLACEHOLDER_INPUT}
                    greeting={scope ? (scope.trialIds.length === 1 ? "Discuss this trial" : `Discuss these ${scope.trialIds.length} trials`) : greeting}
                    prompts={scope ? getScopedPrompts(scope.trialIds.length) : prompts}
                    intakeData={intakeData}
                  /></ChatWidenContext.Provider>}
                </div>
              </div>
              </div>
            </div>
          );
        })()}

        {/* Search History over "dual": a floating drawer card, inset from the
         * stage like the panels themselves, while both panels step back
         * (see HISTORY_* and HistoryDim). Always mounted in "dual" so it can
         * transition both ways. A transparent catcher over the rest of the
         * row closes it on click; Escape closes it too. */}
        {!isMobile && layoutMode === "dual" && (
          <div aria-hidden={!historyOpen} inert={!historyOpen} className={`absolute inset-0 z-30 ${historyOpen ? "" : "pointer-events-none"}`}>
            <div className="absolute inset-0" onClick={() => setHistoryOpen(false)} />
            <div
              role="dialog"
              aria-label="Search history"
              className={`absolute inset-y-3 left-3 w-72 flex flex-col overflow-hidden rounded-[28px] border border-slate-200/70 dark:border-slate-700/60 bg-white dark:bg-[#181D26] ${HISTORY_CARD_SHADOW} ${
                historyOpen ? "opacity-100" : "opacity-0"
              }`}
              style={{
                transform: reduceMotion || historyOpen ? "translateX(0)" : "translateX(calc(-100% - 1.5rem))",
                transition: `transform ${HISTORY_MS}ms ${HISTORY_EASE}, opacity ${reduceMotion ? 200 : historyOpen ? 120 : HISTORY_MS}ms ease-out`,
              }}
            >
              <SearchHistoryPanelContent onClose={() => setHistoryOpen(false)} />
            </div>
          </div>
        )}

        {!isMobile && <LiquidBridge ref={liquidRef} />}
        {revealSince !== null && (
          <ChatRevealWatcher
            key={revealSince}
            since={revealSince}
            onSettle={(reveal) => {
              setRevealSince(null);
              if (reveal) openChatForRun();
            }}
          />
        )}

        {!isMobile && (
          <>
            <PanelSplitter
              stageRef={swipeStageRef}
              percent={effectiveChatPercent}
              visible={layoutMode === "dual" && !historyOpen}
              onCommit={commitChatPercent}
              onCollapse={(which) => setLayoutMode(which === "chat" ? "trial-full" : "chat-full")}
            />
            {layoutMode === "trial-full" && !historyOpen && (
              <PanelEdgeTab
                side="right"
                label={chatActivity === "unread" ? "Show chat (new reply)" : chatActivity === "running" ? "Show chat (replying)" : "Show chat"}
                activity={chatActivity}
                onRestore={showChatBeside}
              />
            )}
            {layoutMode === "chat-full" && !historyOpen && (
              <PanelEdgeTab side="left" label="Show trials" onRestore={() => setLayoutMode("dual")} />
            )}
          </>
        )}

      </div>
      </ChatComposerFocusContext.Provider>
      </MobileDockContext.Provider>

        {/* Mobile Search History: a left drawer over both panes. */}
        {isMobile && mobileSheet === "history" && (
          // Same idea as the desktop drawer (the panes behind step back), tuned per device:
          // - tablet: the same floating card, inset 12px, while the card pane recedes,
          //   blurs and dims (see historyRecede / HistoryDim);
          // - phone: edges are the screen's, so the drawer hugs the left edge (rounded on
          //   the right) and the page behind is frosted by this full-screen scrim instead —
          //   it has no card edge to leave crisp, and it fades with a swipe-to-close drag.
          <div className={`absolute inset-0 z-30 flex ${sheetClosing ? "pointer-events-none" : ""}`}>
            <div
              ref={historyScrimRef}
              className={`absolute inset-0 ${fullBleed ? "bg-slate-900/[0.12] dark:bg-black/45 backdrop-blur-[3px] [@media(prefers-reduced-transparency:reduce)]:backdrop-blur-none" : ""} ${
                sheetClosing ? "animate-out fade-out-0 fill-mode-forwards duration-200" : "animate-in fade-in-0 duration-300 motion-reduce:animate-none"
              }`}
              onClick={dismissMobileSheet}
            />
            <div
              ref={historyDrawerRef}
              role="dialog"
              aria-label="Search history"
              className={`relative flex flex-col overflow-hidden bg-white dark:bg-[#181D26] border border-slate-200/70 dark:border-slate-700/60 ${HISTORY_CARD_SHADOW} ${
                fullBleed ? "h-full rounded-r-[28px] border-l-0" : "m-3 rounded-[28px]"
              } ${
                sheetClosing
                  ? "animate-out fill-mode-forwards duration-200 slide-out-to-left"
                  : "animate-in duration-300 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:animate-none slide-in-from-left"
              }`}
              style={{ width: fullBleed ? "min(85%, 22rem)" : "18rem" }}
            >
              {/* Same header metrics as the Trials tab (pt-4, 28px row, mb-3), so opening it doesn't jump. */}
              <div className={`flex items-center justify-between mb-3 pt-4 shrink-0 ${HISTORY_PADDING_X}`}>
                <span className="text-lg leading-7 font-semibold text-slate-900 dark:text-white">
                  Search History
                </span>
                <Tooltip label="Close search history">
                  <button
                    onClick={dismissMobileSheet}
                    aria-label="Close search history"
                    className={HISTORY_CLOSE_BTN}
                  >
                    <X className="w-4 h-4" strokeWidth={2} />
                  </button>
                </Tooltip>
              </div>
              <div
                className="flex-1 min-h-0 pb-6"
                onClick={(e) => {
                  // Auto-close the drawer after picking/creating a thread.
                  if ((e.target as HTMLElement).closest("button")) {
                    dismissMobileSheet();
                  }
                }}
              >
                <ThreadListSidebar paddingX={HISTORY_PADDING_X} />
              </div>
            </div>
          </div>
        )}

        {!scope && showMatchModal && (
          <MatchProfileModal
            onConfirm={(profile: MatchProfile, message: string) => {
              setShowMatchModal(false);
              // Structured profile → straight to `trial_search`, no LLM
              // (agent's "panel_search" route); `message` is the chat record.
              aui.thread.append(routedMessage(message, "panel_search", { search_args: matchProfileToSearchArgs(profile) }));
            }}
            onClose={() => setShowMatchModal(false)}
          />
        )}

        {!scope && showClinicianModal && (
          <ClinicianModal
            initialStep="prescreen"
            onConfirm={(message: string) => {
              setShowClinicianModal(false);
              aui.thread.append(routedMessage(message, "trial_search"));
            }}
            onClose={() => setShowClinicianModal(false)}
          />
        )}

        {!loading && !hydrationError && !scope && <TrialSearchChatBridge />}
    </>
  );
}

/** Shared "Search History" header + list, used both as an inline column
 * (desktop "dual" layout) and inside a floating overlay (desktop
 * fullscreen layouts) — see AssistantPanelBody. */
/** A panel stepping back behind the History drawer: dimmed within its own corners (not the page or the gap); the card itself blurs (see `historyRecede`). */
function HistoryDim({ on }: { on: boolean }) {
  return (
    <div
      aria-hidden
      className={`pointer-events-none absolute inset-0 z-40 rounded-[inherit] bg-slate-900/[0.1] dark:bg-black/40 transition-opacity ease-out ${on ? "opacity-100" : "opacity-0"}`}
      style={{ transitionDuration: `${HISTORY_MS}ms` }}
    />
  );
}

function SearchHistoryPanelContent({ onClose }: { onClose: () => void }) {
  return (
    <div className="w-72 h-full flex flex-col pt-4 lg:pt-6 pb-6">
      {/* Same header as the mobile History drawer and the panels: 18px title, X to close. */}
      <div className={`flex items-center justify-between mb-3 shrink-0 ${HISTORY_PADDING_X}`}>
        <span className="text-lg leading-7 font-semibold text-slate-900 dark:text-white">
          Search History
        </span>
        <Tooltip label="Close search history">
          <button
            onClick={onClose}
            aria-label="Close search history"
            // -mr-1.5 cancels the button's own padding so the icon's right edge
            // lines up with the "New Search" button below.
            className={HISTORY_CLOSE_BTN}
          >
            <X className="w-4 h-4" strokeWidth={2} />
          </button>
        </Tooltip>
      </div>
      <div className="flex-1 min-h-0">
        <ThreadListSidebar paddingX={HISTORY_PADDING_X} />
      </div>
    </div>
  );
}

/**
 * Header row for the Trial Panel (and mobile/fullscreen Chat): New Search
 * (no open/close state, so no highlight) plus Search History. Switching to
 * Chat on mobile is the bottom tab bar's job.
 *
 * These are content actions, so they carry text labels; window controls
 * (fullscreen) stay icon-only. Labels only show when the nearest
 * `@container` (the panel/chat header) is ≥ @xl — narrower than that they
 * collapse back to icons so a long dynamic title isn't squeezed.
 */
/**
 * Follows the run a question started (messages from index `since` on) and
 * settles once: `true` when the answer's first words arrive, `false` if the
 * run turns into a trial search (its results land in the list instead) or
 * ends without any answer text (stopped, failed).
 */
function ChatRevealWatcher({ since, onSettle }: { since: number; onSettle: (reveal: boolean) => void }) {
  const signal = useAuiState((s) => {
    const fresh = s.thread.messages.slice(since);
    const answers = fresh.filter((m) => m.role === "assistant");
    if (answers.some((m) => m.content.some((p) => p.type === "tool-call" && p.toolName === "trial_search"))) return "search";
    if (answers.some((m) => m.content.some((p) => p.type === "text" && p.text.trim().length > 0))) return "text";
    return s.thread.isRunning ? "running" : "idle";
  });
  const onSettleRef = useRef(onSettle);
  onSettleRef.current = onSettle;
  // "idle" right after sending can be the moment before the run starts; it
  // only means "ended" once the run has been seen going.
  const sawRunningRef = useRef(false);
  useEffect(() => {
    if (signal === "running") sawRunningRef.current = true;
    else if (signal === "text") onSettleRef.current(true);
    else if (signal === "search" || sawRunningRef.current) onSettleRef.current(false);
  }, [signal]);
  return null;
}

function TrialPanelHeaderIcons({
  historyOpen,
  onToggleHistory,
}: {
  historyOpen: boolean;
  onToggleHistory: () => void;
}) {
  const buttonClass = (active: boolean) => `${panelHeaderBtn(active ? "active" : "default")} ${PANEL_HEADER_BTN_LABELLED}`;
  const labelClass = PANEL_HEADER_LABEL;
  return (
    <div className="flex items-center gap-0.5">
      <Tooltip label="New search">
        <ThreadListPrimitive.New asChild>
          <button aria-label="New search" className={buttonClass(false)}>
            <Plus className="w-4 h-4" strokeWidth={2} />
            <span className={labelClass}>New search</span>
          </button>
        </ThreadListPrimitive.New>
      </Tooltip>
      <Tooltip label={historyOpen ? "Close search history" : "Search history"}>
        <button
          onClick={onToggleHistory}
          aria-label="Search history"
          aria-pressed={historyOpen}
          className={buttonClass(historyOpen)}
        >
          <History className="w-4 h-4" strokeWidth={2} />
          <span className={labelClass}>History</span>
        </button>
      </Tooltip>
    </div>
  );
}

