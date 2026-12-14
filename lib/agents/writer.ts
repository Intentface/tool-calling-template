// @/lib/agents/writer.ts
import { streamText } from "ai";
import { getMockMode, today } from "../config";
import { describeEvent, type EventItem } from "../events";
import { writerModel } from "../models";
import { loadSkill } from "../skills";
import { runMockWriter } from "../mock/writer";

// THE WRITER
// The Writer turns the chosen events into the proposal document. It follows
// the house format in /skills/event-proposal/SKILL.md, which it loads as a
// skill. Change that file and the proposals change with it.

export const WRITER_SKILL = "event-proposal";

export type WriterInput = {
  events: EventItem[]; // the events to propose, with their facts
  notes: string; // what Henna wants: budget, who goes, changes to make...
  document: string; // the proposal as it is now (may be empty, may be edited by Henna)
  abortSignal?: AbortSignal;
};

// Yields the proposal as it grows: each value is the full text so far.
export async function* runWriter(input: WriterInput): AsyncGenerator<string> {
  const mock = getMockMode();
  if (mock) {
    yield* runMockWriter(input);
    return;
  }

  const skill = await loadSkill(WRITER_SKILL);

  const result = streamText({
    model: writerModel(),
    instructions: `You are the Writer. You write event proposals for a company's People & Culture lead to send to her CEO.
Today is ${today()}.

Follow this house format exactly:

${skill.instructions}

Answer with the complete proposal in Markdown and nothing else: no greeting, no comments, no code fence.`,
    prompt: `Events to propose (facts from the event database):
${input.events.map((event) => `- ${describeEvent(event)} | url: ${event.url}\n  ${event.summary ?? ""}`).join("\n")}

What the People & Culture lead asked for:
${input.notes}

${
  input.document.trim()
    ? `The proposal as it is now. She may have edited it by hand, so keep her wording wherever the request does not ask for a change:\n\n${input.document}`
    : "There is no proposal yet. Write the first draft."
}`,
    abortSignal: input.abortSignal,
  });

  let markdown = "";
  for await (const chunk of result.textStream) {
    markdown += chunk;
    yield markdown;
  }
}
