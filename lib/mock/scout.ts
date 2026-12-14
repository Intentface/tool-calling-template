// @/lib/mock/scout.ts
import type { MockMode, MockScenario } from "../config";
import type { EventItem, ScoutPick } from "../events";
import type { ScoutOptions, ScoutSearch } from "../agents/scout";
import fixtures from "./events.json";
import { sleep } from "./sleep";

// MOCK SCOUT
// Replays a canned search with no LLM and no network. There are four
// scenarios. With MOCK=1 the four parallel searches get one each, in this
// order. With MOCK=fast (or slow, empty, failed) every search gets that one.

export const mockEvents = fixtures as EventItem[];

const ORDER: MockScenario[] = ["fast", "slow", "empty", "failed"];

// Each step is [how long it takes in ms, the log line it produces]
const STEPS: Record<MockScenario, Array<[number, string]>> = {
  fast: [
    [150, "connecting to events.intentface.com (MCP)"],
    [500, 'search_events {"topics":["ai"],"regions":["nordics"],"types":["conference","summit"]} → 14 events'],
    [400, "shortlist → 3 picks"],
  ],
  slow: [
    [300, "connecting to events.intentface.com (MCP)"],
    [3500, 'search_events {"topics":["software","ai"],"regions":["europe"],"audiences":["developers"],"from":"2027-01-01"} → 25 events'],
    [4000, 'search_events {"topics":["software"],"regions":["europe"],"about":"hands-on engineering talks, no sales pitches","offset":25} → 25 events'],
    [3500, 'get_event {"slug":"ai-in-production-newcastle-upon-tyne-2027-06"} → 1 events'],
    [4500, 'search_events {"topics":["ai"],"regions":["dach","benelux"],"types":["conference"]} → 9 events'],
    [3000, "shortlist → 4 picks"],
  ],
  empty: [
    [200, "connecting to events.intentface.com (MCP)"],
    [1200, 'search_events {"topics":["ai"],"cities":["Helsinki"],"types":["workshop"],"free":true} → 0 events'],
    [1400, 'search_events {"topics":["ai"],"countries":["FI"],"types":["workshop"]} → 0 events'],
    [600, "shortlist → 0 picks"],
  ],
  failed: [
    [200, "connecting to events.intentface.com (MCP)"],
    [3000, 'search_events {"topics":["product"],"regions":["europe"],"audiences":["designers"]} → no response'],
  ],
};

const REASONS = [
  "Technical programme aimed at practising engineers, not a sales event.",
  "Close enough to reach on a short flight, and the dates avoid the summer holidays.",
  "Covers applied AI with talks from teams running it in production.",
  "Well-established event with a strong developer track.",
];

export async function runMockScout(
  _search: ScoutSearch,
  mode: Exclude<MockMode, false>,
  { index, onLog, abortSignal }: ScoutOptions,
): Promise<ScoutPick[]> {
  const scenario = mode === "mixed" ? ORDER[index % ORDER.length] : mode;

  for (const [ms, line] of STEPS[scenario]) {
    await sleep(ms, abortSignal);
    onLog(line);
  }

  if (scenario === "failed") {
    throw new Error("events.intentface.com did not respond (timeout after 3s)");
  }
  if (scenario === "empty") return [];

  // Hand out different fixture events to different searches
  const count = scenario === "fast" ? 3 : 4;
  const start = scenario === "fast" ? index * 3 : 3 + index * 2;
  return Array.from({ length: count }, (_, i) => ({
    ...mockEvents[(start + i) % mockEvents.length],
    why: REASONS[(index + i) % REASONS.length],
  }));
}
