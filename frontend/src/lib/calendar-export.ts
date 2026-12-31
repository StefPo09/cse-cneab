import type { Event } from "@/lib/api";
import { EVENT_TIME_ZONE, eventInstant } from "@/lib/events";

function escapeCalendarText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}

function foldCalendarLine(value: string): string {
  let line = "";
  let byteLength = 0;
  const folded: string[] = [];

  for (const character of value) {
    const characterBytes = new TextEncoder().encode(character).length;
    if (byteLength + characterBytes > 73) {
      folded.push(line);
      line = ` ${character}`;
      byteLength = characterBytes + 1;
    } else {
      line += character;
      byteLength += characterBytes;
    }
  }
  folded.push(line);
  return folded.join("\r\n");
}

function toUtcTimestamp(date: Date): string {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

/** Start and end as instants; an event without an end is given one hour. */
function calendarRange(event: Event): [string, string] {
  const startsAt = eventInstant(event.starts_at);
  const endsAt = event.ends_at
    ? eventInstant(event.ends_at)
    : new Date(startsAt.getTime() + 60 * 60 * 1000);
  return [toUtcTimestamp(startsAt), toUtcTimestamp(endsAt)];
}

export function createCalendarFile(event: Event, pageUrl: string): string {
  const [startsAt, endsAt] = calendarRange(event);
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Consiliul Școlar al Elevilor CNEAB//Evenimente//RO",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:event-${event.id}@cse-cneab.adv.ro`,
    `DTSTAMP:${toUtcTimestamp(new Date())}`,
    `DTSTART:${startsAt}`,
    `DTEND:${endsAt}`,
    `SUMMARY:${escapeCalendarText(event.title)}`,
    `DESCRIPTION:${escapeCalendarText(event.description)}`,
    ...(event.location
      ? [`LOCATION:${escapeCalendarText(event.location)}`]
      : []),
    `URL:${pageUrl}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return `${lines.map(foldCalendarLine).join("\r\n")}\r\n`;
}

export function googleCalendarUrl(event: Event, pageUrl: string): string {
  // Long descriptions would make an address Google refuses; the link has the rest.
  const characters = Array.from(event.description);
  const summary =
    characters.length > 800
      ? `${characters.slice(0, 800).join("")}…`
      : event.description;
  const parameters = new URLSearchParams({
    action: "TEMPLATE",
    text: event.title,
    dates: calendarRange(event).join("/"),
    ctz: EVENT_TIME_ZONE,
    details: `${summary}\n\n${pageUrl}`,
    ...(event.location ? { location: event.location } : {}),
  });
  return `https://calendar.google.com/calendar/render?${parameters}`;
}
