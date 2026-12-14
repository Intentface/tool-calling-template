// @/lib/agents/planner.ts
import { tool, type InferUITools, type UIDataTypes, type UIMessage } from "ai";
import { z } from "zod";
import { today } from "../config";
import { describeEvent, type EventItem, type ScoutPick } from "../events";
import { runScout } from "./scout";
import { runWriter, WRITER_SKILL } from "./writer";

// THE PLANNER
// The Planner is the agent Henna talks to. It does not search or write
// itself. It decides what to do next and hands the work to the other agents
// through two tools:
//
//   scoutEvents    starts several Scouts in parallel, one per search angle
//   writeProposal  asks the Writer to draft or revise the proposal
//
// Both tools report progress while they run (see "yield" below), so the UI
// can show what is happening during a long wait.

export const plannerInstructions = (document: string) => `You are the Planner, an assistant that helps a People & Culture lead put together a proposal of tech and AI events to send people to.
Today is ${today()}.

She is not technical. Never mention agents, tools, searches running in parallel, MCP or slugs. Talk like a helpful colleague: short, plain, warm.

How you work:
1. Understand what she needs. If something important is missing (budget, who should go, when, where), ask for it in one short message, three questions at most. If she has given enough to start, start.
2. Call scoutEvents with 2 to 4 different search angles that together cover what she needs.
3. Tell her briefly what came back: the strongest options, and anything that came up empty or failed. Do not repeat every detail.
4. When she has picked events, or asks for a proposal, call writeProposal. Pass the slugs of the chosen events and notes with everything the Writer needs: budget, who goes, tone, length.
5. When she asks to change the proposal, call writeProposal again with the change in the notes. Never write or rewrite the proposal in the chat yourself.

${
  document.trim()
    ? `The proposal document currently contains:\n\n${document}`
    : "The proposal document is empty."
}`;

// What scoutEvents reports for each search
export type ScoutRun = {
  label: string;
  brief: string;
  status: "searching" | "done" | "empty" | "failed";
  log: string[]; // one line per step the Scout took
  events: ScoutPick[];
  error?: string;
};

// What writeProposal reports
export type ProposalDraft = {
  status: "writing" | "done" | "failed";
  skill: string; // the skill the Writer followed
  markdown: string; // the proposal so far
  error?: string;
};

// Things the tools need from the current request
export type PlannerContext = {
  document: string; // the proposal as Henna sees it right now
  knownEvents: Map<string, EventItem>; // every event found so far, by slug
};

export function createPlannerTools({ document, knownEvents }: PlannerContext) {
  return {
    scoutEvents: tool({
      description:
        "Search for events from several angles at once. Each search is run by its own Scout.",
      inputSchema: z.object({
        searches: z
          .array(
            z.object({
              label: z
                .string()
                .describe('Short name, e.g. "Nordic AI conferences"'),
              brief: z
                .string()
                .describe(
                  "What to look for, in plain words: topic, audience, place, dates, anything to avoid",
                ),
            }),
          )
          .min(1)
          .max(4),
      }),

      // "async function*" makes this a generator: every "yield" sends the
      // current state to the UI as a preliminary result, and the last yield
      // is the final result. Each yield replaces the previous one.
      execute: async function* ({ searches }, { abortSignal }) {
        const runs: ScoutRun[] = searches.map((search) => ({
          ...search,
          status: "searching",
          log: [],
          events: [],
        }));
        const snapshot = () => structuredClone({ searches: runs });

        // The Scouts run at the same time. Whenever one of them has news it
        // calls changed(), which wakes up the loop below to send an update.
        let dirty = false;
        let wake: (() => void) | undefined;
        const changed = () => {
          dirty = true;
          wake?.();
        };

        let running = runs.length;
        runs.forEach((run, index) => {
          const onLog = (line: string) => {
            console.log(`[scout ${index + 1}: ${run.label}] ${line}`);
            run.log.push(line);
            changed();
          };
          runScout(run, { index, onLog, abortSignal })
            .then((events) => {
              run.events = events;
              run.status = events.length > 0 ? "done" : "empty";
              for (const event of events) knownEvents.set(event.slug, event);
            })
            .catch((error) => {
              run.status = "failed";
              run.error = error instanceof Error ? error.message : String(error);
            })
            .finally(() => {
              console.log(`[scout ${index + 1}: ${run.label}] ${run.status}`);
              running--;
              changed();
            });
        });

        yield snapshot();
        while (running > 0) {
          if (!dirty) await new Promise<void>((resolve) => (wake = resolve));
          dirty = false;
          wake = undefined;
          yield snapshot();
        }
        yield snapshot();
      },

      // The UI gets the full result above. The Planner's LLM only needs a
      // summary, which keeps its context small.
      toModelOutput: ({ output }) => ({
        type: "text",
        value: output.searches
          .map((run: ScoutRun) => {
            if (run.status === "failed") return `${run.label}: FAILED (${run.error})`;
            if (run.status === "empty") return `${run.label}: no events found`;
            return `${run.label}:\n${run.events.map((event) => `- ${describeEvent(event)} | why: ${event.why}`).join("\n")}`;
          })
          .join("\n\n"),
      }),
    }),

    writeProposal: tool({
      description:
        "Draft the proposal document, or revise it. The Writer follows the house format and the result replaces the document.",
      inputSchema: z.object({
        slugs: z
          .array(z.string())
          .min(1)
          .max(5)
          .describe("Slugs of the events to propose"),
        notes: z
          .string()
          .describe(
            "Everything the Writer needs: budget, who should go, what to change, tone, length",
          ),
      }),

      execute: async function* ({ slugs, notes }, { abortSignal }) {
        const draft: ProposalDraft = {
          status: "writing",
          skill: WRITER_SKILL,
          markdown: "",
        };
        const events = slugs
          .map((slug) => knownEvents.get(slug))
          .filter((event) => event !== undefined);

        if (events.length === 0) {
          yield { ...draft, status: "failed", error: "None of these events are known. Search for events first." } satisfies ProposalDraft;
          return;
        }

        console.log(`[writer] drafting with skill "${WRITER_SKILL}" for ${events.length} events`);
        yield { ...draft };
        for await (const markdown of runWriter({ events, notes, document, abortSignal })) {
          draft.markdown = markdown;
          yield { ...draft };
        }
        console.log(`[writer] done (${draft.markdown.split(/\s+/).length} words)`);
        yield { ...draft, status: "done" } satisfies ProposalDraft;
      },

      // The Planner does not need the whole proposal back, only how it went
      toModelOutput: ({ output }) => ({
        type: "text",
        value:
          output.status === "failed"
            ? `Failed: ${output.error}`
            : "The proposal is now in the document. Do not repeat it in the chat.",
      }),
    }),
  };
}

export type PlannerTools = ReturnType<typeof createPlannerTools>;

// The message type for the frontend. It makes message.parts fully typed:
// "tool-scoutEvents" parts carry ScoutRun[], "tool-writeProposal" parts carry
// a ProposalDraft.
export type CopilotMessage = UIMessage<
  never,
  UIDataTypes,
  InferUITools<PlannerTools>
>;
