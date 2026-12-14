// @/lib/agents/scout.ts
import { generateText, tool, isStepCount, hasToolCall } from "ai";
import { z } from "zod";
import { getMockMode, today } from "../config";
import type { EventItem, ScoutPick } from "../events";
import { getEventTools } from "../mcp";
import { scoutModel } from "../models";
import { runMockScout } from "../mock/scout";

// THE SCOUT
// A Scout takes one search brief ("hands-on AI engineering conferences in the
// Nordics, March to June") and comes back with a short list of real events.
// The Planner starts several Scouts at once, one per search angle.
//
// A Scout has its own conversation with the LLM. It can call the MCP tools
// from events.intentface.com as many times as it needs, and it finishes by
// calling `shortlist` with the events it picked.

export type ScoutSearch = {
  label: string; // short name for the UI, e.g. "Nordic AI conferences"
  brief: string; // what to look for, in plain words
};

export type ScoutOptions = {
  index: number; // position among the parallel searches (used by mock mode)
  onLog: (line: string) => void; // called for each step the Scout takes
  abortSignal?: AbortSignal;
};

const instructions = () => `You are the Scout. You find upcoming tech and AI events for a company's People & Culture lead.
Today is ${today()}.

You get one search brief. Use search_events to find matching events:
- Use the structured filters (topics, audiences, types, countries, cities, regions, from, to) for everything they cover, and put the rest in "about".
- If a search returns few results, drop the narrowest filter and search again before giving up.
- Two or three searches are usually enough.

Then call shortlist with the 2 to 4 events that fit the brief best. For each one give its slug and one plain sentence on why it fits, based only on the event data.
If nothing fits, call shortlist with an empty list. Always finish by calling shortlist.`;

export async function runScout(
  search: ScoutSearch,
  options: ScoutOptions,
): Promise<ScoutPick[]> {
  const mock = getMockMode();
  if (mock) return runMockScout(search, mock, options);

  const { onLog, abortSignal } = options;

  // Every event the Scout sees, by slug. The final picks are looked up here,
  // so the facts (dates, city, price, link) come straight from the data
  // source and are never retyped by the LLM.
  const seen = new Map<string, EventItem>();
  let picks: Array<{ slug: string; why: string }> = [];

  const shortlist = tool({
    description: "Finish the search by handing back the events you picked.",
    inputSchema: z.object({
      picks: z
        .array(
          z.object({
            slug: z.string().describe("The event's slug from search_events"),
            why: z.string().describe("One sentence on why it fits the brief"),
          }),
        )
        .max(4),
    }),
    execute: async (input) => {
      picks = input.picks;
      return "ok";
    },
  });

  onLog("connecting to events.intentface.com (MCP)");
  const eventTools = await getEventTools();

  await generateText({
    model: scoutModel(),
    instructions: instructions(),
    prompt: search.brief,
    tools: { ...eventTools, shortlist },
    // Stop when the Scout calls shortlist, or after 6 steps at the latest
    stopWhen: [hasToolCall("shortlist"), isStepCount(6)],
    abortSignal,

    // Called after each step. We use it to log progress and to collect events.
    onStepEnd: (step) => {
      for (const result of step.toolResults) {
        if (result.toolName === "shortlist") {
          onLog(`shortlist → ${picks.length} picks`);
          continue;
        }
        const events = readEvents(result.output);
        for (const event of events) seen.set(event.slug, event);
        onLog(
          `${result.toolName} ${JSON.stringify(result.input)} → ${events.length} events`,
        );
      }
    },
  });

  return picks
    .filter((pick) => seen.has(pick.slug))
    .map((pick) => ({ ...seen.get(pick.slug)!, why: pick.why }));
}

// MCP tools answer with { content: [{ type: "text", text: "<json>" }] }.
// This pulls the events out of that JSON.
function readEvents(output: unknown): EventItem[] {
  try {
    const content = (output as { content?: Array<{ text?: string }> }).content;
    const data = JSON.parse(content?.[0]?.text ?? "{}");
    if (Array.isArray(data.events)) return data.events;
    if (data.slug) return [data]; // get_event returns a single event
  } catch {
    // Not JSON (for example list_vocabulary errors): nothing to collect
  }
  return [];
}
