"use client";

import Link from "next/link";

import type { EventSummary } from "@/lib/api";

const weekdays = ["Lu", "Ma", "Mi", "Jo", "Vi", "Sâ", "Du"];

function localDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function EventsCalendar({
  events,
  month,
  onMonthChange,
  loading = false,
}: {
  events: EventSummary[];
  month: Date;
  onMonthChange: (month: Date) => void;
  /** The events of this month have not arrived yet. */
  loading?: boolean;
}) {
  const year = month.getFullYear();
  const monthIndex = month.getMonth();
  const firstWeekday = (new Date(year, monthIndex, 1).getDay() + 6) % 7;
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate();
  const monthEvents = events.filter((event) => {
    const startsAt = new Date(event.starts_at);
    return startsAt.getFullYear() === year && startsAt.getMonth() === monthIndex;
  });
  const calendarDays: (Date | null)[] = [
    ...Array.from({ length: firstWeekday }, () => null),
    ...Array.from(
      { length: daysInMonth },
      (_, index) => new Date(year, monthIndex, index + 1),
    ),
  ];
  while (calendarDays.length % 7 !== 0) {
    calendarDays.push(null);
  }

  const eventsByDay = new Map<string, EventSummary[]>();
  for (const event of monthEvents) {
    const key = localDateKey(new Date(event.starts_at));
    eventsByDay.set(key, [...(eventsByDay.get(key) ?? []), event]);
  }

  return (
    <section
      aria-label="Calendarul evenimentelor"
      className="admin-panel p-4 sm:p-6"
    >
      <div className="mb-5 flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={() => onMonthChange(new Date(year, monthIndex - 1, 1))}
          aria-label="Luna anterioară"
          className="border border-border-subtle px-3 py-2 text-sm font-semibold text-brand-navy transition hover:bg-brand-emerald-soft"
        >
          ← <span className="hidden sm:inline">Anterior</span>
        </button>
        <h2 className="font-serif text-xl font-bold capitalize text-brand-navy sm:text-2xl">
          {new Intl.DateTimeFormat("ro-RO", {
            month: "long",
            year: "numeric",
          }).format(month)}
        </h2>
        <button
          type="button"
          onClick={() => onMonthChange(new Date(year, monthIndex + 1, 1))}
          aria-label="Luna următoare"
          className="border border-border-subtle px-3 py-2 text-sm font-semibold text-brand-navy transition hover:bg-brand-emerald-soft"
        >
          <span className="hidden sm:inline">Următor</span> →
        </button>
      </div>

      <div
        role="region"
        aria-label="Zilele lunii"
        tabIndex={0}
        className="overflow-x-auto"
      >
        <div className="min-w-[700px]">
          <div className="grid grid-cols-7 border-b border-border-subtle">
            {weekdays.map((weekday) => (
              <div
                key={weekday}
                className="px-2 py-3 text-center text-xs font-bold uppercase tracking-wide text-text-secondary"
              >
                {weekday}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-7">
            {calendarDays.map((date, index) => {
              const dayEvents = date
                ? eventsByDay.get(localDateKey(date)) ?? []
                : [];
              return (
                <div
                  key={date ? localDateKey(date) : `empty-${index}`}
                  className={`min-h-28 border-b border-r border-border-subtle p-2 ${
                    date ? "bg-bg-surface" : "bg-bg-page/60"
                  }`}
                >
                  {date && (
                    <>
                      <time
                        dateTime={localDateKey(date)}
                        className="text-sm font-semibold text-text-primary"
                      >
                        {date.getDate()}
                      </time>
                      <ul className="mt-2 grid gap-1.5">
                        {dayEvents.slice(0, 2).map((event) => (
                          <li key={event.id}>
                            <Link
                              href={`/evenimente/${event.slug}`}
                              title={event.title}
                              className={`block truncate border-l-2 px-1.5 py-1 text-xs font-medium hover:underline ${
                                event.status === "cancelled"
                                  ? "border-alert-red bg-alert-red-bg text-alert-red"
                                  : "border-brand-emerald bg-brand-emerald-soft text-brand-navy"
                              }`}
                            >
                              {event.status === "cancelled" && "Anulat: "}
                              {event.title}
                            </Link>
                          </li>
                        ))}
                        {dayEvents.length > 2 && (
                          <li className="px-1.5 text-xs text-text-secondary">
                            +{dayEvents.length - 2} alte evenimente
                          </li>
                        )}
                      </ul>
                    </>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {loading && (
        <p role="status" className="mt-4 text-center text-sm text-text-secondary">
          Se încarcă evenimentele lunii...
        </p>
      )}
      {!loading && monthEvents.length === 0 && (
        <p className="mt-4 text-center text-sm text-text-secondary">
          Nu sunt evenimente care să corespundă filtrului în această lună.
        </p>
      )}
    </section>
  );
}
