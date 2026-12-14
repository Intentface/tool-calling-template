// @/lib/mcp.ts
import { createMCPClient } from "@ai-sdk/mcp";
import type { ToolSet } from "ai";
import { EVENTS_MCP_URL } from "./config";

// MCP (Model Context Protocol) is a standard way for an AI to use tools that
// live on another server. events.intentface.com has an MCP server with tools
// such as search_events and get_event. The client below connects to it and
// turns those tools into AI SDK tools, ready to hand to an agent.

type MCPClient = Awaited<ReturnType<typeof createMCPClient>>;

// The client is created once and reused between requests
let clientPromise: Promise<MCPClient> | undefined;

function getClient(): Promise<MCPClient> {
  if (!clientPromise) {
    clientPromise = createMCPClient({
      transport: { type: "http", url: EVENTS_MCP_URL },
    });
    // If connecting fails, forget the client so the next request tries again
    clientPromise.catch(() => {
      clientPromise = undefined;
    });
  }
  return clientPromise;
}

// The tools the Scout agent may use. submit_event is left out on purpose:
// the Scout only reads.
export async function getEventTools(): Promise<ToolSet> {
  const client = await getClient();
  const tools: ToolSet = await client.tools();
  const { search_events, get_event, list_vocabulary } = tools;
  return { search_events, get_event, list_vocabulary };
}
