import { z } from "zod";
import OpenAI from "openai";
import type { AgentTool } from "./registry.js";
import { FAST_MODEL } from "../lib/models.js";
import { isReasoningModel, reasoningEffortFor, type ReasoningEffort } from "../lib/model-params.js";

/**
 * Searches the public web via a standalone OpenAI Responses API call using
 * the `web_search` built-in tool — issued from *this* function's own
 * `client.responses.create()` call, not passed through to the agent's main
 * chat model. Wrapping it this way (rather than binding `web_search` as a
 * Responses API tool directly on the main model) means the result comes
 * back as a normal function-tool return value, so it round-trips through
 * the standard LangChain tool_call/ToolMessage protocol just like
 * `trial_search` — see the note on `AgentTool` in `registry.ts` for why
 * that matters for the frontend tool-call UI.
 */
const webSearchSchema = z.object({
  query: z.string().describe("The question or topic to search the web for."),
});

type WebSearchArgs = z.infer<typeof webSearchSchema>;

/**
 * Not FAST_REASONING_EFFORT: "minimal" is rejected alongside web_search, and
 * "none" intermittently stalls the request with no response at all (and is
 * slower when it does answer), which froze the knowledge node.
 */
const WEB_SEARCH_EFFORT = (process.env.WEB_SEARCH_REASONING_EFFORT ?? "low") as ReasoningEffort;

// A stalled search should fail fast (the node answers without it) instead of
// sitting on the SDK's 10-minute default; one retry usually lands.
const WEB_SEARCH_TIMEOUT_MS = Number(process.env.WEB_SEARCH_TIMEOUT_MS ?? 30_000);

// The answering model rewrites this into a short reply anyway, so ask for
// compact facts: ~half the output tokens, and with a "low" search context
// ~5s faster per search in benchmarks (13.7s -> 8.7s avg).
const SEARCH_INSTRUCTIONS =
  "Search the web and return only the key facts as 3-6 short bullets (max ~120 words total), each with its source. No intro or conclusion.";

let client: OpenAI | undefined;
function getClient(): OpenAI {
  client ??= new OpenAI({ timeout: WEB_SEARCH_TIMEOUT_MS, maxRetries: 1 });
  return client;
}

type UrlCitation = {
  type: "url_citation";
  url: string;
  title: string;
};

async function searchWeb({ query }: WebSearchArgs) {
  try {
    const model = process.env.WEB_SEARCH_MODEL ?? FAST_MODEL;
    const response = await getClient().responses.create({
      model,
      reasoning: isReasoningModel(model) ? { effort: reasoningEffortFor(model, WEB_SEARCH_EFFORT) } : undefined,
      instructions: SEARCH_INSTRUCTIONS,
      input: query,
      tools: [{ type: "web_search", search_context_size: "low" }],
      include: ["web_search_call.action.sources"],
    });

    const sources: { url: string; title: string }[] = [];
    for (const item of response.output) {
      if (item.type !== "message") continue;
      for (const part of item.content) {
        if (part.type !== "output_text") continue;
        for (const annotation of part.annotations ?? []) {
          if ((annotation as UrlCitation).type === "url_citation") {
            const citation = annotation as UrlCitation;
            sources.push({ url: citation.url, title: citation.title });
          }
        }
      }
    }

    return {
      success: true,
      summary: response.output_text,
      count: sources.length,
      sources,
    };
  } catch (error) {
    return {
      success: false,
      error: error instanceof Error ? error.message : "Web search failed.",
    };
  }
}

export const webSearchTool: AgentTool<WebSearchArgs> = {
  name: "web_search",
  activityLabel: "Searching the web",
  description: "Search the public web for current information not in the knowledge base.",
  schema: webSearchSchema,
  execute: searchWeb,
};
