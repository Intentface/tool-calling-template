// @/lib/mock/planner-model.ts
import type {
  LanguageModelV4,
  LanguageModelV4Prompt,
  LanguageModelV4StreamPart,
} from "@ai-sdk/provider";
import { simulateReadableStream } from "ai";
import { getMockMode } from "../config";
import { mockEvents } from "./scout";

// MOCK PLANNER MODEL
// A stand-in for the LLM behind the Planner. It follows a fixed script, so
// the whole flow can be replayed without an API key:
//
//   1st message from Henna   →  asks two clarifying questions
//   2nd message              →  starts four searches (scoutEvents)
//   any later message        →  drafts or revises the proposal (writeProposal)
//                               unless it contains "search" or "find",
//                               which starts the searches again
//
// Everything after the model (the tools, the progress updates, the stream to
// the browser) is the real code, so what you see in the UI has the same shape
// as in a real run.

type Reply = { text: string; toolCall?: { name: string; input: unknown } };

const SEARCHES = [
  { label: "AI conferences in the Nordics", brief: "AI and GenAI conferences or summits in the Nordics for software engineers, next 6 months" },
  { label: "Developer conferences in Europe", brief: "Practical software engineering conferences elsewhere in Europe, technical talks, no vendor shows" },
  { label: "Hands-on workshops near Helsinki", brief: "Free or cheap hands-on AI workshops in or near Helsinki" },
  { label: "Product and design events", brief: "AI events in Europe for designers and product managers" },
];

function decide(prompt: LanguageModelV4Prompt): Reply {
  const last = prompt.at(-1);

  // A tool just finished: comment on its result
  if (last?.role === "tool") {
    const result = last.content.find((part) => part.type === "tool-result");
    if (result?.toolName === "scoutEvents") return { text: afterSearch() };
    return { text: "The draft is in the document. Tell me what you'd like to change, or edit it yourself." };
  }

  const userTurns = prompt.filter((message) => message.role === "user").length;
  const hasSearched = prompt.some(
    (message) =>
      message.role === "tool" &&
      message.content.some((part) => part.type === "tool-result" && part.toolName === "scoutEvents"),
  );
  const lastText =
    last?.role === "user"
      ? last.content.map((part) => (part.type === "text" ? part.text : "")).join(" ")
      : "";

  if (!hasSearched && userTurns <= 1) {
    return { text: "Happy to help with that. Two quick things first: roughly what budget do you have, and who should go (engineers, designers, a mix)?" };
  }
  if (!hasSearched || /\b(search|find|look)/i.test(lastText)) {
    return {
      text: "Got it. I'll look at this from a few angles.",
      toolCall: { name: "scoutEvents", input: { searches: SEARCHES } },
    };
  }
  return {
    text: "On it. I'll put the proposal together.",
    toolCall: {
      name: "writeProposal",
      input: { slugs: mockEvents.slice(0, 3).map((event) => event.slug), notes: lastText },
    },
  };
}

function afterSearch(): string {
  switch (getMockMode()) {
    case "empty":
      return "I couldn't find anything that fits. Should I widen the search, for example to all of Europe or a longer time frame?";
    case "failed":
      return "Sorry, the event searches didn't go through. Do you want me to try again?";
    case "fast":
    case "slow":
      return "I found a good handful of options. The strongest look like the first three. Want me to draft the proposal with those?";
    default:
      return "Here's where I got to. Two searches came back with solid options. I found no hands-on workshops near Helsinki, and the search for product and design events failed, so I can retry that one. Want me to draft the proposal with the three strongest?";
  }
}

let callCount = 0;

export function createMockPlannerModel(): LanguageModelV4 {
  return {
    specificationVersion: "v4",
    provider: "mock",
    modelId: "mock-planner",
    supportedUrls: {},

    doGenerate: async () => {
      throw new Error("The mock planner model only supports streaming");
    },

    doStream: async ({ prompt }) => {
      const reply = decide(prompt);
      const chunks: LanguageModelV4StreamPart[] = [
        { type: "stream-start", warnings: [] },
        { type: "text-start", id: "text-1" },
        // One chunk per word, so the text streams in like a real answer
        ...reply.text.split(/(?<=\s)/).map(
          (delta): LanguageModelV4StreamPart => ({ type: "text-delta", id: "text-1", delta }),
        ),
        { type: "text-end", id: "text-1" },
      ];

      if (reply.toolCall) {
        const id = `mock-call-${++callCount}-${Date.now()}`;
        const input = JSON.stringify(reply.toolCall.input);
        chunks.push(
          // The tool input streams in too, in 40-character pieces
          { type: "tool-input-start", id, toolName: reply.toolCall.name },
          ...(input.match(/.{1,40}/g) ?? []).map(
            (delta): LanguageModelV4StreamPart => ({ type: "tool-input-delta", id, delta }),
          ),
          { type: "tool-input-end", id },
          { type: "tool-call", toolCallId: id, toolName: reply.toolCall.name, input },
        );
      }

      chunks.push({
        type: "finish",
        finishReason: { unified: reply.toolCall ? "tool-calls" : "stop", raw: undefined },
        usage: {
          inputTokens: { total: 0, noCache: 0, cacheRead: undefined, cacheWrite: undefined },
          outputTokens: { total: 0, text: 0, reasoning: undefined },
        },
      });

      return {
        stream: simulateReadableStream({ chunks, initialDelayInMs: 500, chunkDelayInMs: 35 }),
      };
    },
  };
}
