// @/app/api/chat/route.ts
import {
  streamText,
  isStepCount,
  convertToModelMessages,
  toUIMessageStream,
  createUIMessageStreamResponse,
} from "ai";
import {
  createPlannerTools,
  plannerInstructions,
  type CopilotMessage,
} from "@/lib/agents/planner";
import { getMockMode } from "@/lib/config";
import type { EventItem } from "@/lib/events";
import { mockEvents } from "@/lib/mock/scout";
import { plannerModel } from "@/lib/models";

// Parallel searches plus a draft can take a while (in seconds)
export const maxDuration = 120;

// HOW A REQUEST FLOWS
//
//   browser ──► Planner ──► scoutEvents ──► Scout ┐
//   (useChat)   (the LLM     (tool)         Scout ├─► events.intentface.com (MCP)
//               Henna                       Scout ┘
//               talks to) ──► writeProposal ──► Writer ──► skills/event-proposal
//                             (tool)
//
// The agents live in /lib/agents. This file only wires the Planner to the
// browser.

export async function POST(req: Request) {
  // messages: the conversation so far
  // document: the proposal as it is in the browser right now (see the
  //           sendMessage call in components/chat.tsx)
  const { messages, document = "" }: { messages: CopilotMessage[]; document?: string } =
    await req.json();

  // The server keeps nothing between requests. Events found earlier are read
  // back from the conversation, so the Writer can use them.
  const knownEvents = collectKnownEvents(messages);
  const tools = createPlannerTools({ document, knownEvents });

  const result = streamText({
    model: plannerModel(),
    instructions: plannerInstructions(document),

    // Convert UIMessages from the frontend to ModelMessages for the LLM.
    // Passing the tools lets each tool decide what the LLM sees of its
    // result (toModelOutput). Tool calls cut short by "Stop" are dropped.
    messages: await convertToModelMessages(messages, {
      tools,
      ignoreIncompleteToolCalls: true,
    }),

    tools,

    // The Planner may take up to 6 steps per message
    // (for example: search, comment, write, comment)
    stopWhen: isStepCount(6),
  });

  // Stream everything to the browser: text, tool calls, and the progress
  // updates the tools yield while they run
  return createUIMessageStreamResponse({
    stream: toUIMessageStream({
      stream: result.stream,
      tools,
      // Send the real error message to the browser. Fine for a starter,
      // but think about what Henna should see instead.
      onError: (error) => (error instanceof Error ? error.message : String(error)),
    }),
  });
}

function collectKnownEvents(messages: CopilotMessage[]): Map<string, EventItem> {
  const known = new Map<string, EventItem>();
  if (getMockMode()) {
    for (const event of mockEvents) known.set(event.slug, event);
  }
  for (const message of messages) {
    for (const part of message.parts) {
      if (part.type !== "tool-scoutEvents" || !part.output) continue;
      for (const run of part.output.searches) {
        for (const event of run.events) known.set(event.slug, event);
      }
    }
  }
  return known;
}
