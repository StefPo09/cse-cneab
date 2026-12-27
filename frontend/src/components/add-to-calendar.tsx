"use client";

import type { Event } from "@/lib/api";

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

function createCalendarFile(event: Event): string {
  const startsAt = new Date(event.starts_at);
  const endsAt = event.ends_at
    ? new Date(event.ends_at)
    : new Date(startsAt.getTime() + 60 * 60 * 1000);
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Consiliul Elevilor CNEAB//Evenimente//RO",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:event-${event.id}@cse-cneab.adv.ro`,
    `DTSTAMP:${toUtcTimestamp(new Date())}`,
    `DTSTART:${toUtcTimestamp(startsAt)}`,
    `DTEND:${toUtcTimestamp(endsAt)}`,
    `SUMMARY:${escapeCalendarText(event.title)}`,
    `DESCRIPTION:${escapeCalendarText(event.description)}`,
    ...(event.location
      ? [`LOCATION:${escapeCalendarText(event.location)}`]
      : []),
    `URL:${window.location.href}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return `${lines.map(foldCalendarLine).join("\r\n")}\r\n`;
}

export function AddToCalendar({ event }: { event: Event }) {
  function downloadCalendarFile() {
    const calendar = createCalendarFile(event);
    const file = new Blob([calendar], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${event.slug}.ics`;
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  return (
    <button
      type="button"
      onClick={downloadCalendarFile}
      className="mt-8 inline-flex items-center gap-2 bg-brand-emerald px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-navy"
    >
      Adaugă în calendar <span aria-hidden="true">＋</span>
    </button>
  );
}
