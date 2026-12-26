"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { EventsCalendar } from "@/components/events-calendar";
import { getPublishedEvents, type Event } from "@/lib/api";

type EventsState = {
  events: Event[] | null;
  loaded: boolean;
  now: number;
};

type EventFilter = "all" | "upcoming" | "past";
type EventView = "list" | "calendar";

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("ro-RO", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(value));
}

function EventCard({ event, isPast = false }: { event: Event; isPast?: boolean }) {
  const startsAt = new Date(event.starts_at);
  const endsAt = event.ends_at ? new Date(event.ends_at) : null;

  return (
    <article
      className={`brand-card grid gap-5 bg-bg-surface p-5 sm:grid-cols-[88px_1fr] sm:items-start ${
        isPast ? "opacity-85" : ""
      }`}
    >
      <time
        dateTime={event.starts_at}
        className="flex min-h-20 flex-row items-center gap-3 bg-gradient-to-b from-brand-navy to-brand-emerald px-4 py-3 text-white sm:flex-col sm:justify-center sm:gap-0 sm:px-3"
      >
        <span className="font-serif text-3xl font-bold leading-none">
          {startsAt.getDate()}
        </span>
        <span className="text-sm font-semibold uppercase text-brand-gold">
          {new Intl.DateTimeFormat("ro-RO", { month: "short" }).format(startsAt)}
        </span>
        <span className="text-xs text-white/75">{startsAt.getFullYear()}</span>
      </time>

      <div className="min-w-0">
        <p className="text-sm font-semibold text-brand-emerald">
          {endsAt && endsAt.toDateString() !== startsAt.toDateString()
            ? `${formatDate(event.starts_at)} – ${formatDate(endsAt.toISOString())}`
            : formatDate(event.starts_at)}
          {event.location ? ` · ${event.location}` : ""}
        </p>
        <h3 className="mt-2 font-serif text-2xl font-semibold leading-snug text-brand-navy">
          <Link
            href={`/evenimente/${event.slug}`}
            className="transition hover:text-brand-emerald"
          >
            {event.title}
          </Link>
        </h3>
        <p className="mt-3 whitespace-pre-line text-[15px] leading-7 text-text-secondary">
          {event.description}
        </p>
        {isPast && (
          <span className="mt-4 inline-block border border-border-subtle px-2.5 py-1 text-xs font-medium text-text-secondary">
            Eveniment încheiat
          </span>
        )}
        <Link
          href={`/evenimente/${event.slug}`}
          className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-brand-emerald hover:text-brand-navy"
        >
          Detalii despre eveniment <span aria-hidden="true">→</span>
        </Link>
      </div>
    </article>
  );
}

export function EventsList() {
  const [state, setState] = useState<EventsState>({
    events: null,
    loaded: false,
    now: 0,
  });
  const [filter, setFilter] = useState<EventFilter>("all");
  const [view, setView] = useState<EventView>("list");
  const [calendarMonth, setCalendarMonth] = useState<Date | null>(null);

  useEffect(() => {
    let isMounted = true;

    getPublishedEvents().then((events) => {
      if (isMounted) {
        const now = Date.now();
        const currentMonth = new Date(now);
        setState({ events, loaded: true, now });
        setCalendarMonth(
          new Date(currentMonth.getFullYear(), currentMonth.getMonth(), 1),
        );
      }
    });

    return () => {
      isMounted = false;
    };
  }, []);

  if (!state.loaded) {
    return (
      <p className="border border-border-subtle bg-bg-surface px-5 py-8 text-center text-text-secondary">
        Se încarcă evenimentele...
      </p>
    );
  }

  if (state.events === null) {
    return (
      <p
        role="status"
        className="border border-dashed border-border-subtle bg-bg-surface px-5 py-8 text-center text-text-secondary"
      >
        Nu am putut încărca evenimentele acum. Te rugăm să revii puțin mai târziu.
      </p>
    );
  }

  const upcoming = state.events
    .filter((event) => {
      const relevantDate = event.ends_at ?? event.starts_at;
      return new Date(relevantDate).getTime() >= state.now;
    })
    .sort(
      (first, second) =>
        new Date(first.starts_at).getTime() -
        new Date(second.starts_at).getTime(),
    );
  const past = state.events
    .filter((event) => {
      const relevantDate = event.ends_at ?? event.starts_at;
      return new Date(relevantDate).getTime() < state.now;
    })
    .sort(
      (first, second) =>
        new Date(second.starts_at).getTime() -
        new Date(first.starts_at).getTime(),
    );

  if (upcoming.length === 0 && past.length === 0) {
    return (
      <p className="border border-dashed border-border-subtle bg-bg-surface px-5 py-8 text-center text-text-secondary">
        Momentan nu există evenimente publicate. Revino în curând!
      </p>
    );
  }

  const selectedEvents =
    filter === "upcoming"
      ? upcoming
      : filter === "past"
        ? past
        : state.events;

  const renderSection = (
    title: string,
    events: Event[],
    isPast: boolean,
  ) => (
    <section aria-label={title}>
      <div className="mb-6 flex items-center gap-3">
        <span
          aria-hidden="true"
          className={`size-2.5 rounded-full ring-4 ${
            isPast
              ? "bg-brand-gold ring-brand-gold-soft"
              : "bg-brand-emerald ring-brand-emerald-soft"
          }`}
        />
        <h2 className="font-serif text-2xl font-bold text-brand-navy sm:text-3xl">
          {title}
        </h2>
      </div>
      {events.length === 0 ? (
        <p className="border border-dashed border-border-subtle bg-bg-surface px-5 py-6 text-text-secondary">
          {isPast
            ? "Nu există evenimente anterioare."
            : "Nu sunt evenimente viitoare anunțate momentan."}
        </p>
      ) : (
        <div className="grid gap-5">
          {events.map((event) => (
            <EventCard key={event.id} event={event} isPast={isPast} />
          ))}
        </div>
      )}
    </section>
  );

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div
          role="group"
          aria-label="Filtrează evenimentele"
          className="flex flex-wrap gap-2"
        >
          {(
            [
              ["all", "Toate"],
              ["upcoming", "Viitoare"],
              ["past", "Trecute"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={filter === value}
              onClick={() => setFilter(value)}
              className={`border px-4 py-2 text-sm font-semibold transition ${
                filter === value
                  ? "border-brand-emerald bg-brand-emerald text-white"
                  : "border-border-subtle bg-bg-surface text-brand-navy hover:bg-brand-emerald-soft"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <div
          role="group"
          aria-label="Afișare evenimente"
          className="flex gap-2"
        >
          {(
            [
              ["list", "Listă"],
              ["calendar", "Calendar"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={view === value}
              onClick={() => setView(value)}
              className={`border px-4 py-2 text-sm font-semibold transition ${
                view === value
                  ? "border-brand-navy bg-brand-navy text-white"
                  : "border-border-subtle bg-bg-surface text-brand-navy hover:bg-brand-emerald-soft"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {view === "calendar" ? (
        calendarMonth ? (
          <EventsCalendar
            events={selectedEvents}
            month={calendarMonth}
            onMonthChange={setCalendarMonth}
          />
        ) : (
          <p role="status" className="text-center text-text-secondary">
            Se pregătește calendarul...
          </p>
        )
      ) : filter === "all" ? (
        <div className="space-y-14">
          {renderSection("Evenimente viitoare", upcoming, false)}
          {past.length > 0 && renderSection("Evenimente anterioare", past, true)}
        </div>
      ) : (
        renderSection(
          filter === "upcoming" ? "Evenimente viitoare" : "Evenimente anterioare",
          selectedEvents,
          filter === "past",
        )
      )}
    </div>
  );
}
