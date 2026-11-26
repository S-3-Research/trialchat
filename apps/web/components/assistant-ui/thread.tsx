"use client";

import type { FC, ComponentProps } from "react";
import { useEffect, useRef, useState } from "react";
import { VOICE_INPUT_ERROR_EVENT } from "@/lib/voiceDictationAdapters";
import {
  ThreadPrimitive,
  ComposerPrimitive,
  MessagePrimitive,
  ActionBarPrimitive,
  AuiIf,
  groupPartByType,
  useAuiState,
} from "@assistant-ui/react";
import {
  ArrowUp,
  Square,
  Copy,
  RotateCcw,
  Search,
  NotebookText,
  CircleHelp,
  Stethoscope,
  ClipboardCheck,
  Map as MapIcon,
  Sparkles,
  ShieldCheck,
  Scale,
  Users,
  ArrowRight,
  Mic,
  type LucideIcon,
} from "lucide-react";
import type { ChatStarterPrompt } from "@/lib/types/prompts";
import { BarScrollIndicator } from "@/components/ui/BarScrollIndicator";
import { MarkdownText } from "@/components/assistant-ui/markdown-text";
import { GetTrialsToolUI, WebSearchToolUI, KnowledgeBaseToolUI, ThinkingAccordion, ThinkingDots, ThreadThinkingIndicator } from "@/components/assistant-ui/tool-ui";
import { useTrialSearch } from "@/contexts/TrialSearchContext";
import { Tooltip } from "@/components/ui/Tooltip";

/**
 * Thread UI built from native assistant-ui primitives, styled to match the
 * "calm clinical assistant" visual direction: light cool-gray canvas, large
 * white rounded panel, soft diffuse shadows, generous whitespace, pale-blue
 * user bubbles, borderless assistant prose, and a floating pill composer.
 */
/**
 * Shared max-width for the message list, welcome screen, and composer so
 * all three stay visually aligned within the panel — previously
 * `max-w-3xl` was hand-repeated in three separate JSX spots below, an easy
 * place for the values to drift out of sync.
 */
const CONTENT_MAX_WIDTH = "max-w-[52rem]";

/**
 * Horizontal inset of the chat column, driven by the column's own width
 * (container queries) rather than the viewport: 24px when narrow, 32px
 * once it's ≥27rem (the dual layout from ~1270px up, matching the Trial
 * Panel's xl padding), 40px when chat is the wide/fullscreen surface.
 * Needs an `@container` ancestor that spans the chat column.
 */
export const CHAT_PADDING_X = "px-6 @[27rem]:px-8 @2xl:px-10";

/**
 * Chat-side half of "Plan A" (the Trial-Panel header badge, in
 * TrialPanel.tsx, is the other half): a quiet, self-dismissing
 * acknowledgement of a Panel-sourced filter/sort change, rendered
 * directly in the message column instead of only in the (possibly
 * collapsed, or off-screen on mobile) Panel header. Mirrors
 * TrialPanel.tsx's own `lastChangeEvent`-watching effect — see that
 * file's comment for why only Panel-sourced refine actions (never paging,
 * a brand-new search or a Chat-sourced one) get this nudge.
 */
/**
 * Plan A's chat-side half: a permanent (not fading) log of Panel-sourced * filter/sort changes, rendered as plain divider lines interleaved
 * into the chat column — one per `search.lastChangeEvent` (see
 * TrialSearchContext.tsx's `runSearch`). Deliberately NOT persisted into
 * the LangGraph thread (no LLM round-trip, no transcript entry — these
 * never touch the backend) and NOT saved into `PersistedTrialSearch`, so
 * the log resets on a thread switch/reload the same way Trial Panel's own
 * open/closed state does.
 *
 * Rendered as a single trailing block AFTER `ThreadPrimitive.Messages`
 * (true chronological interleaving isn't possible for a client-only,
 * non-persisted event), so without pruning it would stay visually
 * "pinned" below the message list forever — including once new messages
 * get appended ABOVE it after a send, making it look stuck/stale rather
 * than tied to the filter action that just happened. To avoid that, each
 * recorded event remembers how many messages existed when it fired; once
 * `messages.length` grows past that snapshot (i.e. the user has sent/
 * received anything since), the event is dropped instead of lingering.
 */
const TrialPanelChangeNotice: FC<{ messageCount: number }> = ({ messageCount }) => {
  const { search } = useTrialSearch();
  const [events, setEvents] = useState<{ id: string; message: string; messageCount: number }[]>([]);
  const lastSearchIdRef = useRef<string | undefined>(undefined);
  const lastShownChangeIdRef = useRef<string | undefined>(undefined);
  useEffect(() => {
    // A new search (brand-new topic, or a different thread's search
    // hydrated in) gets a fresh `search.id` — the prior search's change
    // log no longer applies, so clear it rather than carrying stale
    // "Filters updated" lines into an unrelated search's messages.
    if (search.id !== lastSearchIdRef.current) {
      lastSearchIdRef.current = search.id;
      lastShownChangeIdRef.current = undefined;
      setEvents([]);
      return;
    }
    const event = search.lastChangeEvent;
    if (!event || event.id === lastShownChangeIdRef.current) return;
    lastShownChangeIdRef.current = event.id;
    // Paging doesn't change the result set — nothing worth logging here.
    if (event.kind === "page") return;
    const message = `Filters updated \u00b7 ${search.pagination.total} match${search.pagination.total === 1 ? "" : "es"}`;
    setEvents((prev) => [...prev, { id: event.id, message, messageCount }]);
  }, [search.id, search.lastChangeEvent, search.pagination.total, messageCount]);
  // Drop any event recorded against an older (smaller) message count —
  // a new message has been appended above it since, so it no longer
  // reads as "just happened" and would otherwise stay stuck looking
  // pinned beneath the growing conversation instead.
  useEffect(() => {
    setEvents((prev) => {
      const next = prev.filter((e) => e.messageCount >= messageCount);
      return next.length === prev.length ? prev : next;
    });
  }, [messageCount]);
  if (events.length === 0) return null;
  return (
    <div className="flex flex-col gap-1">
      {events.map((e) => (
        <div key={e.id} className="flex items-center gap-3 py-1 text-xs text-slate-400 dark:text-slate-500">
          <span className="h-px flex-1 bg-slate-200 dark:bg-slate-700" />
          <span className="shrink-0 font-medium text-slate-500 dark:text-slate-400">{e.message}</span>
          <span className="h-px flex-1 bg-slate-200 dark:bg-slate-700" />
        </div>
      ))}
    </div>
  );
};

export const Thread: FC<{
  placeholder: string;
  greeting: string;
  prompts: ChatStarterPrompt[];
  isScoped?: boolean;
}> = ({ placeholder, greeting, prompts, isScoped = false }) => {
  // Short top fade, matched by the viewport's `pt-3` so the first message
  // starts just below it. (It used to be taller to clear a floating "Find
  // matching trials" pill that no longer lives in the chat column.)
  const topInset = "0.75rem";
  // Drives TrialPanelChangeNotice's pruning (see that component's doc
  // comment) — needs the live message count to detect "a new message
  // has been appended since this notice fired".
  const messageCount = useAuiState((s) => s.thread.messages.length);
  const viewportRef = useRef<HTMLDivElement>(null);
  return (
    <ThreadPrimitive.Root className="@container flex flex-col h-full w-full bg-transparent">
      {/* Non-scrolling wrapper so the bar indicator can sit beside (not
          inside, and not under the fade mask of) the scrolling viewport. */}
      <div className="relative flex-1 min-h-0 flex flex-col">
      <ThreadPrimitive.Viewport
        ref={viewportRef}
        className={`flex-1 min-h-0 overflow-y-auto bar-scroll ${CHAT_PADDING_X} pb-4 pt-3 ${isScoped ? "mt-2" : "mt-0"} flex flex-col`}
        style={{
          maskImage: `linear-gradient(to bottom, transparent, black ${topInset}, black calc(100% - 2rem), transparent 100%)`,
          WebkitMaskImage: `linear-gradient(to bottom, transparent, black ${topInset}, black calc(100% - 2rem), transparent 100%)`,
        }}
      >
        <ThreadPrimitive.Empty>
          <ThreadWelcome greeting={greeting} prompts={prompts} />
        </ThreadPrimitive.Empty>

        <div className={`mx-auto w-full min-w-0 ${CONTENT_MAX_WIDTH} flex flex-col gap-6 @2xl:px-6`}>
          <ThreadPrimitive.Messages
            components={{
              UserMessage,
              AssistantMessage,
            }}
          />
          {/*
           * Plan A's chat-side half: a Panel-sourced filter/sort/page
           * change (see `search.lastChangeEvent`, set by
           * TrialSearchContext.tsx's `runSearch`) is a side effect of
           * something the user did in the Trial Panel, not a chat
           * message — so it's never persisted into the LangGraph thread
           * (no LLM round-trip, no transcript entry). But it still
           * deserves a quiet, in-context acknowledgement in the column
           * the user is actually looking at, not just the Panel header
           * badge. Rendered as the newest/last item in the message
           * flow (true timestamp-interleaving with real messages isn't
           * possible for a client-only, non-persisted event) and fades
           * out the same way the Panel's own badge does.
           */}
          <TrialPanelChangeNotice messageCount={messageCount} />
          {/*
           * Thread-scoped (not message-scoped) indicator covering the gap
           * between the user sending a message and any assistant message
           * shell existing yet — i.e. while LangGraph's `intention`
           * classifier node is running, before a branch node has appended
           * anything. See ThreadThinkingIndicator's doc comment.
           */}
          <ThreadThinkingIndicator />
        </div>
      </ThreadPrimitive.Viewport>
      <BarScrollIndicator target={viewportRef} />
      </div>

      <div className={`shrink-0 ${CHAT_PADDING_X} pb-6 pt-2`}>
        <div className={`mx-auto w-full ${CONTENT_MAX_WIDTH}`}>
          <Composer placeholder={placeholder} />
        </div>
      </div>
    </ThreadPrimitive.Root>
  );
};

const PROMPT_ICONS: Record<string, LucideIcon> = {
  search: Search,
  "circle-question": CircleHelp,
  notebook: NotebookText,
  stethoscope: Stethoscope,
  "clipboard-check": ClipboardCheck,
  map: MapIcon,
  sparkles: Sparkles,
  shield: ShieldCheck,
  scale: Scale,
  users: Users,
};

const ThreadWelcome: FC<{ greeting: string; prompts: ChatStarterPrompt[] }> = ({
  greeting,
  prompts,
}) => {
  return (
    // Top-aligned, right below the viewport's short top fade.
    <div className={`flex-1 flex flex-col mx-auto w-full ${CONTENT_MAX_WIDTH} justify-start pt-1 gap-6`}>
      <p className="text-xl @lg:text-2xl font-semibold text-slate-800 dark:text-slate-100 tracking-tight leading-snug">
        {greeting}
      </p>

      <div className="flex flex-col gap-2 w-full">
        <p className="text-[13px] font-medium text-slate-500 dark:text-slate-400">Try asking</p>
        {prompts.map((p) => {
          const Icon = PROMPT_ICONS[p.icon ?? ""] ?? CircleHelp;
          return (
            <ThreadPrimitive.Suggestion
              key={p.prompt}
              prompt={p.prompt}
              send
              className="group flex items-start gap-3 rounded-[20px] bg-blue-50 dark:bg-blue-500/15 hover:bg-blue-100 dark:hover:bg-blue-500/25 px-4 py-2.5 text-left text-[15px] text-slate-800 dark:text-slate-100 transition-colors"
            >
              {/* One text line tall (leading-snug at 15px ≈ 21px) so the icon
                  lines up with the first line if a label wraps. */}
              <span className="shrink-0 flex items-center h-[1.3rem] text-blue-600 dark:text-blue-400">
                <Icon className="w-4 h-4" strokeWidth={2} />
              </span>
              <span className="flex-1 min-w-0 leading-snug">{p.label}</span>
              <span className="shrink-0 flex items-center h-[1.3rem] text-blue-600 dark:text-blue-400 opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all">
                <ArrowRight className="w-4 h-4" strokeWidth={2} />
              </span>
            </ThreadPrimitive.Suggestion>
          );
        })}
      </div>
    </div>
  );
};

const ToolCallFallback: FC<{ toolName: string; status: { type: string } }> = ({
  toolName,
  status,
}) => (
  <div className="rounded-2xl border border-slate-200/80 dark:border-slate-700/70 bg-white dark:bg-slate-900 px-4 py-3 my-2 text-sm text-slate-500 dark:text-slate-400">
    <span className="font-semibold text-slate-600 dark:text-slate-300">{toolName}</span>{" "}
    {status.type === "running" ? "is running…" : `(${status.type})`}
  </div>
);
const UserMessage: FC = () => {
  return (
    <MessagePrimitive.Root className="flex justify-end">
      <div className="max-w-[85%] min-w-0 [overflow-wrap:anywhere] rounded-[22px] bg-blue-50 dark:bg-blue-500/15 text-slate-800 dark:text-slate-100 px-4 py-3 text-base leading-relaxed">
        <MessagePrimitive.Content />
      </div>
    </MessagePrimitive.Root>
  );
};

const AssistantMessage: FC = () => {
  return (
    <MessagePrimitive.Root className="group flex justify-start">
      <div className="max-w-[92%] w-full min-w-0 [overflow-wrap:anywhere] text-slate-900 dark:text-slate-100 text-base leading-[1.6]">
        {/*
         * `reasoning` parts only exist when the branch node's model runs
         * on OpenAI's Responses API with `reasoning.summary` enabled (see
         * apps/agent/src/factories/create-agent-node.ts) — currently the
         * knowledge/api_agent/other_questions branches on gpt-5-mini.
         * `tool-call` parts always exist. Both get coalesced into a single
         * collapsible "Thought for Ns" group via `groupPartByType`, which
         * groups by real adjacency in the parts array (no reordering, no
         * synthetic data messages) — see tool-ui.tsx's `ThinkingAccordion`.
         * The raw reasoning summary text itself is intentionally never
         * rendered (see tool-ui.tsx) — `ThinkingAccordion` derives its own
         * plain-text tool-call timeline directly from live part state via
         * `indices`, so `children` (the group's recursively-rendered
         * subtree) isn't needed/passed here.
         */}
        <ThinkingDots />
        <MessagePrimitive.GroupedParts
          groupBy={groupPartByType({
            reasoning: ["group-thought"],
            "tool-call": ["group-thought"],
          })}
        >
          {({ part }) => {
            switch (part.type) {
              case "group-thought":
                return (
                  <ThinkingAccordion status={part.status} indices={part.indices} />
                );
              case "text":
                return <MarkdownText />;
              case "reasoning":
                // Intentionally not rendered — see comment above.
                return null;
              case "tool-call":
                // Rendered directly from the part's own fields (not via
                // `part.toolUI`) since that requires registering each tool
                // in assistant-ui's global tool-UI registry (the
                // deprecated `useAssistantToolUI` hook) — these components
                // already tolerate the raw args/result shapes LangGraph's
                // tool_call/ToolMessage protocol produces (see tool-ui.tsx).
                //
                // A call rejected by `maxCallsPerTool` (see
                // create-agent-node.ts) carries `artifact: { rejected: true
                // }` on its ToolMessage so it round-trips here as
                // `part.artifact` — it's not a real invocation (no request
                // was made), so it renders nothing rather than a spurious
                // "no results"/error card.
                if ((part.artifact as { rejected?: boolean } | undefined)?.rejected) {
                  return null;
                }
                switch (part.toolName) {
                  case "trial_search":
                    return (
                      <GetTrialsToolUI
                        {...(part as unknown as ComponentProps<typeof GetTrialsToolUI>)}
                      />
                    );
                  case "web_search":
                    return (
                      <WebSearchToolUI
                        {...(part as unknown as ComponentProps<typeof WebSearchToolUI>)}
                      />
                    );
                  case "knowledge_base":
                    return (
                      <KnowledgeBaseToolUI
                        {...(part as unknown as ComponentProps<typeof KnowledgeBaseToolUI>)}
                      />
                    );
                  default:
                    return <ToolCallFallback toolName={part.toolName} status={part.status} />;
                }
              case "data":
                return part.dataRendererUI;
              default:
                return null;
            }
          }}
        </MessagePrimitive.GroupedParts>
        <ActionBarPrimitive.Root className="flex items-center gap-1 mt-2 -ml-1.5 opacity-0 group-hover:opacity-100 transition-opacity">
          <ActionBarPrimitive.Copy className="flex items-center justify-center w-7 h-7 rounded-full text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:text-slate-500 dark:hover:text-slate-300 dark:hover:bg-slate-800 transition-colors">
            <Copy className="w-3.5 h-3.5" strokeWidth={1.75} />
          </ActionBarPrimitive.Copy>
          <ActionBarPrimitive.Reload className="flex items-center justify-center w-7 h-7 rounded-full text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:text-slate-500 dark:hover:text-slate-300 dark:hover:bg-slate-800 transition-colors">
            <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.75} />
          </ActionBarPrimitive.Reload>
        </ActionBarPrimitive.Root>
      </div>
    </MessagePrimitive.Root>
  );
};

/** Dictation adapters report failures (mic blocked, transcription failed, nothing heard) via VOICE_INPUT_ERROR_EVENT. */
const VoiceInputError: FC = () => {
  const [message, setMessage] = useState<string | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const onError = (e: Event) => {
      setMessage((e as CustomEvent<string>).detail);
      clearTimeout(timer);
      timer = setTimeout(() => setMessage(null), 5000);
    };
    window.addEventListener(VOICE_INPUT_ERROR_EVENT, onError);
    return () => { window.removeEventListener(VOICE_INPUT_ERROR_EVENT, onError); clearTimeout(timer); };
  }, []);
  return message ? <p role="alert" className="px-2 text-[13px] text-red-600 dark:text-red-400">{message}</p> : null;
};

const Composer: FC<{ placeholder: string }> = ({ placeholder }) => {
  const { search, toggleTrialSelection, markTrialAsked } = useTrialSearch();
  const scopedTrials = (search.selectedTrialIds ?? [])
    .map((id) => search.results.find((t) => t.id === id))
    .filter((t): t is NonNullable<typeof t> => Boolean(t));

  // Sending a message while trials are pinned (blue "Re:" pills) scopes
  // the question to them just as much as a preset "Ask TrialChat" send
  // does — so they should get the same green "being asked" pulse (and the
  // rest of the panel should dim/lock for the run) even though this send
  // went through the composer, not the dropdown. `ComposerPrimitive.Root`
  // composes this `onSubmit` with its own internal submit handler (fires
  // first, see ComposerRoot.js), so this runs on both Enter-to-send and
  // clicking the Send button, right before the actual send() call.
  const markScopedTrialsAsked = () => {
    scopedTrials.forEach((t) => t.id && markTrialAsked(t.id));
  };

  return (
    <ComposerPrimitive.Root
      onSubmit={markScopedTrialsAsked}
      // Same pill as the Trial details ask box: 56px tall for one line
      // (grows with multi-line input), 20px text inset.
      className="flex flex-col justify-center gap-1.5 min-h-14 rounded-[26px] border border-slate-200/80 dark:border-slate-700/70 bg-white dark:bg-slate-900 pl-3 pr-2.5 py-2 focus-within:border-blue-400 dark:focus-within:border-blue-500 transition-colors shadow-[0_12px_32px_-8px_rgba(30,41,59,0.12)] dark:shadow-[0_12px_32px_-8px_rgba(0,0,0,0.4)]">
      {scopedTrials.length > 0 && (
        <div className="flex items-center gap-1.5 flex-wrap px-2 pt-1">
          {scopedTrials.map((trial) => (
            <span
              key={trial.id}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-600 dark:text-blue-400 bg-blue-50 dark:bg-blue-500/10 rounded-full pl-2.5 pr-1.5 py-1 max-w-full"
            >
              <span className="truncate">
                Re: {trial.title ?? trial.id}
              </span>
              <Tooltip label="Clear trial scope">
                <button
                  type="button"
                  aria-label="Clear trial scope"
                  onClick={() => trial.id && toggleTrialSelection(trial.id)}
                  className="shrink-0 rounded-full p-0.5 hover:bg-blue-100 dark:hover:bg-blue-500/20 transition-colors"
                >
                  <span className="block w-3 h-3 leading-none text-center text-sm">×</span>
                </button>
              </Tooltip>
            </span>
          ))}
        </div>
      )}
      <AuiIf condition={(s) => s.composer.dictation != null}>
        <ComposerPrimitive.DictationTranscript className="px-2 text-[13px] text-blue-500 dark:text-blue-400 italic" />
      </AuiIf>
      <VoiceInputError />
      <div className="flex items-end gap-1.5">
        <ComposerPrimitive.Input
          placeholder={scopedTrials.length > 0 ? "Ask about this trial…" : placeholder}
          rows={1}
          className="flex-1 min-w-0 resize-none bg-transparent outline-none text-[15px] leading-[1.5] text-slate-800 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 max-h-40 px-2 py-[7px] sidebar-scrollbar"
        />
        {/* Native assistant-ui dictation — enabled whenever the runtime has a
            DictationAdapter configured (see lib/voiceDictationAdapters.ts).
            Mic swaps to a pulsing stop button while a session is active. */}
        <AuiIf condition={(s) => s.thread.capabilities.dictation && s.composer.dictation == null}>
          {/* Tooltip must wrap the primitive, not sit inside `asChild`: Tooltip
              doesn't forward props, so Dictate's onClick would never reach the button. */}
          <Tooltip label="Start voice input">
            <ComposerPrimitive.Dictate asChild>
              <button
                type="button"
                aria-label="Start voice input"
                className="shrink-0 flex items-center justify-center w-9 h-9 rounded-full border border-slate-200 dark:border-slate-700 text-slate-400 hover:text-blue-600 hover:border-blue-300 dark:text-slate-500 dark:hover:text-blue-400 transition-colors disabled:opacity-30"
              >
                <Mic className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </ComposerPrimitive.Dictate>
          </Tooltip>
        </AuiIf>
        <AuiIf condition={(s) => s.composer.dictation != null}>
          <Tooltip label="Stop voice input">
            <ComposerPrimitive.StopDictation asChild>
              <button
                type="button"
                aria-label="Stop voice input"
                className="shrink-0 flex items-center justify-center w-9 h-9 rounded-full border border-blue-300 bg-blue-50 text-blue-600 dark:bg-blue-500/10 dark:border-blue-500/40 dark:text-blue-400 animate-pulse transition-colors"
              >
                <Square className="w-3.5 h-3.5 fill-current" strokeWidth={0} />
              </button>
            </ComposerPrimitive.StopDictation>
          </Tooltip>
        </AuiIf>
        <ThreadPrimitive.If running>
          <ComposerPrimitive.Cancel className="shrink-0 flex items-center justify-center w-9 h-9 rounded-full bg-slate-800 text-white hover:bg-slate-700 transition-colors">
            <Square className="w-3.5 h-3.5 fill-current" strokeWidth={0} />
          </ComposerPrimitive.Cancel>
        </ThreadPrimitive.If>
        <ThreadPrimitive.If running={false}>
          <ComposerPrimitive.Send className="shrink-0 flex items-center justify-center w-9 h-9 rounded-full bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-30 disabled:hover:bg-blue-600 transition-colors">
            <ArrowUp className="w-4 h-4" strokeWidth={2.25} />
          </ComposerPrimitive.Send>
        </ThreadPrimitive.If>
      </div>
    </ComposerPrimitive.Root>
  );
};
