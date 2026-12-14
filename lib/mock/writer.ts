// @/lib/mock/writer.ts
import type { WriterInput } from "../agents/writer";
import type { EventItem } from "../events";
import { sleep } from "./sleep";

// MOCK WRITER
// Builds a proposal in the house format from the chosen events, without an
// LLM, and streams it out a few words at a time like the real Writer does.

const COUNTRY: Record<string, string> = {
  FI: "Finland", SE: "Sweden", NO: "Norway", DK: "Denmark", DE: "Germany",
  GB: "United Kingdom", ES: "Spain", NL: "Netherlands", AT: "Austria",
};

function costPerPerson(event: EventItem): number {
  const ticket = event.price === "free" ? 0 : event.type === "conference" || event.type === "summit" ? 600 : 150;
  const nordic = ["SE", "NO", "DK", "IS", "EE", "LV", "LT"].includes(event.country ?? "");
  const travel = event.city === "Helsinki" ? 0 : event.country === "FI" ? 100 : nordic ? 250 : 400;
  const days = event.end
    ? Math.max(1, Math.round((Date.parse(event.end) - Date.parse(event.start)) / 86_400_000) + 1)
    : 1;
  // Rounded to the nearest €50, as the house format asks
  const hotel = event.city === "Helsinki" ? 0 : 160 * days;
  return Math.round((ticket + travel + hotel) / 50) * 50;
}

function buildProposal(events: EventItem[], revision: boolean): string {
  // A revision proposes one event fewer, so the document visibly changes
  const chosen = revision && events.length > 1 ? events.slice(0, -1) : events;
  const people = 2;
  const rows = chosen.map((event) => {
    const where = [event.city, COUNTRY[event.country ?? ""] ?? event.country].filter(Boolean).join(", ");
    const cost = costPerPerson(event) * people;
    const tbc = event.price === "free" ? "" : ", ticket TBC";
    return { event, where, cost, line: `| [${event.title}](${event.url}) | ${event.start.slice(0, 10)} | ${where} | ${people} engineers | €${cost.toLocaleString("en")} est.${tbc} |` };
  });
  const total = rows.reduce((sum, row) => sum + row.cost, 0);

  return `# Events proposal: ${chosen[0].start.slice(0, 4)}

**Recommendation:** Send ${people} engineers to each of ${rows.length} event${rows.length === 1 ? "" : "s"}, for an estimated total of €${total.toLocaleString("en")}.

| Event | When | Where | Who goes | Est. cost |
| --- | --- | --- | --- | --- |
${rows.map((row) => row.line).join("\n")}
| **Total** | | | | **€${total.toLocaleString("en")} est.** |

**Why these**

${rows.map((row) => `- **${row.event.title}:** ${row.event.type} for ${row.event.audiences.slice(0, 2).join(" and ") || "engineers"}, covering ${row.event.topics.slice(0, 2).join(" and ")}.`).join("\n")}
${revision && events.length > 1 ? `\n**Considered, not proposed:** ${events.at(-1)!.title}, dropped to bring the total down.\n` : ""}
**Next step:** Approve the budget so we can register while tickets are available.
`;
}

export async function* runMockWriter(input: WriterInput): AsyncGenerator<string> {
  const proposal = buildProposal(input.events, input.document.trim().length > 0);

  // Split into words (keeping the spaces) and send three at a time
  const words = proposal.split(/(?<=\s)/);
  await sleep(600, input.abortSignal);
  for (let i = 0; i < words.length; i += 3) {
    await sleep(40, input.abortSignal);
    yield words.slice(0, i + 3).join("");
  }
}
