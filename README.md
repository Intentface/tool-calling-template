# Event Copilot starter

A working but deliberately raw AI assistant that finds tech and AI events and turns them into a proposal. It is the starting point for the Intentface Design Engineer assignment.

Everything behind the screen works: three AI agents, real event data from [events.intentface.com](https://events.intentface.com), a house format for the proposal. Nothing on the screen is designed: tool calls are printed as JSON, agent progress is a log, and the proposal is a plain textarea. That part is yours.

## Quick start

You need **Node.js 22 or newer**.

```bash
npm install
npm run dev:mock
```

Open [http://localhost:3000](http://localhost:3000). Mock mode needs no API key and uses no tokens (see [Mock mode](#mock-mode)).

To run against a real model and live event data:

1. Copy `.env.example` to `.env.local`.
2. Get a free Gemini API key from [Google AI Studio](https://aistudio.google.com/) and put it in `.env.local`.
3. Run `npm run dev`.

## What happens when the user sends a message

```plaintext
browser ──► Planner ──► scoutEvents ──► Scout ┐
(useChat)                               Scout ├──► events.intentface.com (MCP)
                                        Scout ┘
                    ──► writeProposal ──► Writer ──► skills/event-proposal/SKILL.md
```

| Agent       | What it does                                                                                                                                   | File                                               |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------- |
| **Planner** | The one the user talks to. Asks for missing context, decides what to search for, and hands work to the other two.                                  | [lib/agents/planner.ts](lib/agents/planner.ts)     |
| **Scout**   | Runs one search angle against the event database and returns a shortlist. The Planner starts two to four Scouts at the same time.              | [lib/agents/scout.ts](lib/agents/scout.ts)         |
| **Writer**  | Drafts or revises the proposal. Follows the house format in [skills/event-proposal/SKILL.md](skills/event-proposal/SKILL.md).                   | [lib/agents/writer.ts](lib/agents/writer.ts)       |

Some terms, in case they are new:

- **Tool call**: the model asks the app to run a function for it. The Planner has two tools, `scoutEvents` and `writeProposal`.
- **MCP** (Model Context Protocol): a standard way for a model to use tools that live on another server. The event data comes from the MCP server at [events.intentface.com](https://events.intentface.com/llms.txt).
- **Skill**: a Markdown file with instructions an agent loads when it needs them. Edit the file and the agent's output changes.

## Where things are

```plaintext
app/
  page.tsx               Renders <Chat>
  api/chat/route.ts      Connects the Planner to the browser
components/
  chat.tsx               The whole UI. Start here.
  ui/                    shadcn/ui components (default styling)
lib/
  agents/                Planner, Scout and Writer: prompts and tools
  mock/                  Mock mode: canned searches, canned proposal, sample events
  mcp.ts                 Connection to the events MCP server
  models.ts              Which model each agent uses
  skills.ts              Loads a skill file
  events.ts              The shape of an event
  config.ts              MOCK settings
skills/
  event-proposal/SKILL.md   The house format for proposals
```

## What reaches the browser

`useChat` in [components/chat.tsx](components/chat.tsx) gives you `messages`. Each message has `parts`, and those are fully typed (`CopilotMessage`). There are three kinds you care about.

**Text** from the user or the Planner:

```typescript
{ type: "text", text: "Got it. I'll look at this from a few angles." }
```

**A search**, one part for all the parallel Scouts:

```typescript
{
  type: "tool-scoutEvents",
  state: "output-available", // see the states below
  preliminary: true,         // true while Scouts are still running
  input: { searches: [{ label: "AI conferences in the Nordics", brief: "..." }] },
  output: {
    searches: [
      {
        label: "AI conferences in the Nordics",
        brief: "...",
        status: "done",      // "searching" | "done" | "empty" | "failed"
        log: ["search_events {...} → 14 events", "shortlist → 3 picks"],
        events: [{ slug, title, start, end, city, country, price, type, url, why, ... }],
        error: undefined,    // set when status is "failed"
      },
    ],
  },
}
```

**A draft** of the proposal:

```typescript
{
  type: "tool-writeProposal",
  state: "output-available",
  preliminary: true,         // true while the Writer is still writing
  input: { slugs: ["..."], notes: "Budget 6000 euros, two engineers each..." },
  output: {
    status: "writing",       // "writing" | "done" | "failed"
    skill: "event-proposal", // the skill the Writer followed
    markdown: "# Events proposal: spring 2027\n\n...", // the full text so far
  },
}
```

A tool part moves through these states:

| `state`            | Meaning                                                                                    |
| ------------------ | ------------------------------------------------------------------------------------------ |
| `input-streaming`  | The Planner is still deciding what to ask for. `input` is incomplete.                       |
| `input-available`  | `input` is complete and the tool is about to run.                                           |
| `output-available` | There is an `output`. While `preliminary` is true it keeps being replaced by a newer one.   |
| `output-error`     | The tool crashed. `errorText` says why.                                                     |

The event fields (`start`, `city`, `price`, `url` and so on) come straight from the event database. The `why` on each event and everything in `markdown` is written by a model.

## Mock mode

Mock mode replays canned agent runs, so you can design every state without waiting or paying for a model. The data has the same shape as in a real run, because only the model is replaced: the tools, the progress updates and the stream to the browser are the real code.

| Command                          | Every search is...                                               |
| -------------------------------- | ---------------------------------------------------------------- |
| `npm run dev:mock`               | Four in parallel: one fast, one slow, one empty, one failed      |
| `MOCK=fast npm run dev`          | Done in about a second                                           |
| `MOCK=slow npm run dev`          | About 20 seconds                                                 |
| `MOCK=empty npm run dev`         | Finished with no events                                          |
| `MOCK=failed npm run dev`        | An error                                                         |

The mock Planner follows a fixed script, whatever you type:

1. Your first message: it asks two clarifying questions.
2. Your second message: it starts the searches.
3. Any later message: it drafts the proposal, or revises it if there is one already. A message containing "search" or "find" starts the searches again.

The script lives in [lib/mock/planner-model.ts](lib/mock/planner-model.ts) and the timings in [lib/mock/scout.ts](lib/mock/scout.ts). Change them if you need a different case.

## The event data

[events.intentface.com](https://events.intentface.com) lists upcoming tech and AI events. Its MCP server has these tools, which the Scouts use:

- `search_events`: filter by topic, audience, type, country, city, region and dates, and rank by meaning
- `get_event`: one event with its full description
- `list_vocabulary`: the values the filters accept

One limit to know about: `price` is only `free`, `paid` or `unknown`. The costs in a proposal are estimates the Writer works out from the rules in the skill file.

## What is raw on purpose

- Tool calls are dumped as JSON, including while they stream.
- Agent progress is the `log` array inside that JSON, plus the server console.
- The proposal is a textarea showing Markdown source. When the Writer writes, it overwrites whatever is there, including edits made in the meantime.
- The chat does not scroll to new messages, and the Planner's Markdown is shown as plain text.
- An empty or failed search is just another line of JSON. Errors show the raw error message.
- Which agent did what, and which skill it followed, is only visible in the data.
- The prompts are a first draft.

## What you can change

Everything: the layout, the prompts, the agents, the tools, the skill, the model, the libraries. Keep the chat or replace it. The only fixed points are the scenario in the assignment brief and the event data.

To use another model or provider, edit [lib/models.ts](lib/models.ts). See the [AI SDK providers](https://ai-sdk.dev/docs/foundations/providers-and-models).

## Stack

- [Next.js 16](https://nextjs.org) and React 19
- [Vercel AI SDK v7](https://ai-sdk.dev): `ai`, `@ai-sdk/react`, `@ai-sdk/google`, `@ai-sdk/mcp`
- Google Gemini (`gemini-3.1-flash-lite` by default)
- Tailwind CSS and [shadcn/ui](https://ui.shadcn.com/)
- TypeScript and Zod

## Going further

- **[events.intentface.com](https://events.intentface.com)**: the event data. Its [llms.txt](https://events.intentface.com/llms.txt) describes the MCP server and the JSON API, with every filter the search accepts.
- **[ai-sdk.dev](https://ai-sdk.dev/)**: the Vercel AI SDK docs. Start with [tool calling](https://ai-sdk.dev/docs/ai-sdk-core/tools-and-tool-calling), [subagents and streaming their progress](https://ai-sdk.dev/docs/agents/subagents), [useChat](https://ai-sdk.dev/docs/ai-sdk-ui/chatbot) and [MCP tools](https://ai-sdk.dev/docs/ai-sdk-core/mcp-tools).
- **[ui.intentface.com](https://ui.intentface.com/)**: Intentface UI, an unstyled React primitive library for AI chat interfaces and the app shells around them.
- **[if-ui-elements.vercel.app](https://if-ui-elements.vercel.app/)**: Intentface UI Elements, the Intentface UI library for generative UI.
- **[ui-sdk.dev](https://ui-sdk.dev/)**: UI SDK, a library of behaviors for agents to build and drive user interfaces.

## License

This project is MIT licensed.
