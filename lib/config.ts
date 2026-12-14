// @/lib/config.ts
// One place for the settings the rest of the app reads.

// The MCP server with real event data (see https://events.intentface.com/llms.txt)
export const EVENTS_MCP_URL =
  process.env.EVENTS_MCP_URL ?? "https://events.intentface.com/api/mcp";

// Mock mode replays canned agent runs, so you can design every state
// without an API key and without spending tokens.
//
//   MOCK=1       four parallel searches: one fast, one slow, one empty, one failed
//   MOCK=fast    every search comes back in about a second
//   MOCK=slow    every search takes about 20 seconds
//   MOCK=empty   every search finds nothing
//   MOCK=failed  every search fails
export type MockScenario = "fast" | "slow" | "empty" | "failed";
export type MockMode = false | "mixed" | MockScenario;

const SCENARIOS: MockScenario[] = ["fast", "slow", "empty", "failed"];

export function getMockMode(): MockMode {
  const value = (process.env.MOCK ?? "").toLowerCase();
  if (!value || value === "0" || value === "false") return false;
  return SCENARIOS.includes(value as MockScenario)
    ? (value as MockScenario)
    : "mixed";
}

export function today(): string {
  return new Date().toISOString().slice(0, 10);
}
