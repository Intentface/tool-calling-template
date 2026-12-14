// @/components/chat.tsx
"use client";

import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { CopilotMessage } from "@/lib/agents/planner";
import type { MockMode } from "@/lib/config";

// THE STARTING POINT
// This screen is raw on purpose. Everything works, nothing is designed:
//
//   - tool calls are printed as JSON
//   - agent progress is the "log" array inside that JSON (and the server console)
//   - the proposal is a plain textarea that the Writer overwrites
//
// Nothing here is required to stay. Keep the chat, drop the chat, change the
// layout: the data you need is all in `messages`.

export function Chat({ mockMode }: { mockMode: MockMode }) {
  // The proposal document. Henna can type in it, and so can the Writer.
  const [document, setDocument] = useState("");
  const [input, setInput] = useState("");

  // useChat keeps the conversation and streams the answers in.
  // CopilotMessage makes every part of a message fully typed.
  const { messages, sendMessage, status, stop, error } = useChat<CopilotMessage>({
    transport: new DefaultChatTransport({ api: "/api/chat" }),
  });

  // When the Writer produces text, put it in the document.
  // This overwrites whatever Henna typed in the meantime. A real problem,
  // left for you: what should happen when both of them edit?
  const writerOutput = messages
    .flatMap((message) => message.parts)
    .findLast((part) => part.type === "tool-writeProposal")?.output?.markdown;

  const [appliedOutput, setAppliedOutput] = useState<string>();
  if (writerOutput && writerOutput !== appliedOutput) {
    setAppliedOutput(writerOutput);
    setDocument(writerOutput);
  }

  const busy = status === "submitted" || status === "streaming";

  return (
    <div className="grid h-screen grid-cols-2 gap-4 p-4 font-mono text-sm">
      {/* Left: the conversation */}
      <div className="flex min-h-0 flex-col gap-2">
        <div>
          <b>Chat</b> · status: {status}
          {mockMode && <> · MOCK={mockMode} (no API key needed, no tokens used)</>}
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto border p-2">
          {messages.length === 0 && (
            <p>Ask for tech and AI events to send people to.</p>
          )}

          {messages.map((message) => (
            <div key={message.id}>
              <b>{message.role}</b>
              {message.parts.map((part, index) => {
                switch (part.type) {
                  // Text from Henna or from the Planner
                  case "text":
                    return (
                      <p key={index} className="whitespace-pre-wrap">
                        {part.text}
                      </p>
                    );

                  // The two tools the Planner can call. A tool part has a
                  // `state` (input-streaming, input-available, output-available,
                  // output-error), the `input` the Planner chose and the `output`
                  // so far. While the tool is still running, `preliminary` is true
                  // and `output` keeps being replaced with a newer version.
                  //
                  //   part.output.searches   for tool-scoutEvents (see ScoutRun)
                  //   part.output.markdown   for tool-writeProposal (see ProposalDraft)
                  case "tool-scoutEvents":
                  case "tool-writeProposal":
                    return (
                      <pre
                        key={index}
                        className="max-h-96 overflow-auto bg-slate-100 p-2 text-xs"
                      >
                        {JSON.stringify(part, null, 2)}
                      </pre>
                    );

                  default:
                    return null;
                }
              })}
            </div>
          ))}

          {error && <p className="text-red-600">Error: {error.message}</p>}
        </div>

        <form
          className="flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (!input.trim() || busy) return;
            // The current document travels with every message, so the agents
            // always see what Henna sees (read in app/api/chat/route.ts)
            sendMessage({ text: input }, { body: { document } });
            setInput("");
          }}
        >
          <Textarea
            value={input}
            rows={2}
            placeholder="Say something..."
            onChange={(event) => setInput(event.target.value)}
          />
          {busy ? (
            <Button type="button" onClick={() => stop()}>
              Stop
            </Button>
          ) : (
            <Button type="submit">Send</Button>
          )}
        </form>
      </div>

      {/* Right: the proposal */}
      <div className="flex min-h-0 flex-col gap-2">
        <b>Proposal</b>
        <Textarea
          className="min-h-0 flex-1 resize-none"
          value={document}
          placeholder="The proposal will appear here. You can edit it."
          onChange={(event) => setDocument(event.target.value)}
        />
      </div>
    </div>
  );
}
