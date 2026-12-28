"use client";

import type { Event } from "@/lib/api";
import { createCalendarFile, googleCalendarUrl } from "@/lib/calendar-export";

export function AddToCalendar({
  event,
  pageUrl,
}: {
  event: Event;
  pageUrl: string;
}) {
  function downloadCalendarFile() {
    const calendar = createCalendarFile(event, pageUrl);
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
    <div className="mt-8 flex flex-wrap gap-3">
      <button
        type="button"
        onClick={downloadCalendarFile}
        className="inline-flex items-center gap-2 bg-brand-emerald px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-navy"
      >
        Adaugă în calendar (.ics) <span aria-hidden="true">＋</span>
      </button>
      <a
        href={googleCalendarUrl(event, pageUrl)}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-2 border border-brand-emerald px-5 py-3 text-sm font-semibold text-brand-emerald transition hover:bg-brand-emerald-soft"
      >
        Google Calendar <span className="sr-only">(se deschide într-o filă nouă)</span>
        <span aria-hidden="true">↗</span>
      </a>
    </div>
  );
}
