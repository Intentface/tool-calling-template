// @/lib/events.ts
// The shape of an event as events.intentface.com returns it.
// These are facts from the data source. The agents pass them along untouched,
// so the UI can trust them more than anything the LLM writes.

export type EventItem = {
  slug: string;
  title: string;
  summary: string | null;
  start: string; // ISO date ("2027-05-18") when allDay, otherwise a UTC instant
  end: string | null;
  allDay: boolean;
  timezone: string | null;
  mode: "in_person" | "online" | "hybrid" | string;
  venue: string | null;
  city: string | null;
  country: string | null; // ISO 3166 alpha-2, e.g. "FI"
  organizer: string | null;
  price: "free" | "paid" | "unknown" | string;
  type: string; // conference, summit, meetup, workshop...
  topics: string[];
  audiences: string[];
  url: string; // the organizer's page, for registration
  page: string; // the event on events.intentface.com
};

// One event a Scout picked, with its reason for picking it
export type ScoutPick = EventItem & { why: string };

// A compact, one-line version of an event for prompts and logs
export function describeEvent(event: EventItem): string {
  const when = event.end && event.end.slice(0, 10) !== event.start.slice(0, 10)
    ? `${event.start.slice(0, 10)} to ${event.end.slice(0, 10)}`
    : event.start.slice(0, 10);
  const where = [event.city, event.country].filter(Boolean).join(", ") || event.mode;
  return `${event.title} | ${when} | ${where} | ${event.type} | price: ${event.price} | slug: ${event.slug}`;
}
