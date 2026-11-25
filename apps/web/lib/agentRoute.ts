import type { unstable_createLangGraphStream } from "@assistant-ui/react-langgraph";

type AgentStream = ReturnType<typeof unstable_createLangGraphStream>;

/**
 * Graph branches a UI action can route to directly, skipping the agent's
 * intent classifier (allowlisted in apps/agent/src/nodes/intention.ts).
 * "panel_search" also skips the LLM: it must come with structured
 * `search_args` (see `criteriaToSearchArgs`).
 */
export type AgentRoute = "trial_search" | "trial_qa" | "panel_search";

/**
 * Builds a `thread.append` payload. With a `route`, it rides on the
 * message's assistant-ui `runConfig.custom` (the only shape assistant-ui
 * allows); `withAgentRoute` turns it into this run's LangGraph
 * `config.configurable.route` — per-run only, never persisted to the thread.
 */
export function routedMessage(text: string, route?: AgentRoute, extra?: Record<string, unknown>) {
  if (!route) return text;
  return {
    role: "user" as const,
    content: [{ type: "text" as const, text }],
    runConfig: { custom: { ...extra, route } },
  };
}

/**
 * assistant-ui forwards a message's `runConfig` verbatim as the LangGraph
 * run `config`, where `custom` means nothing — map it (route plus any
 * extra per-run values, e.g. `search_args`) to `configurable`.
 *
 * LangGraph stores a run's `configurable` on the thread and merges it into
 * every LATER run, so the hint is pinned to the message that carries it
 * (`route_message_id`); the agent ignores it once a newer message arrives.
 */
export function withAgentRoute(stream: AgentStream): AgentStream {
  return async function* (messages, config) {
    const custom = (config.runConfig as { custom?: Record<string, unknown> } | undefined)?.custom;
    const last = messages.at(-1);
    if (typeof custom?.route !== "string" || !last) {
      yield* await stream(messages, config);
      return;
    }
    const id = last.id ?? crypto.randomUUID();
    yield* await stream(
      [...messages.slice(0, -1), { ...last, id }],
      { ...config, runConfig: { configurable: { ...custom, route_message_id: id } } }
    );
  };
}
