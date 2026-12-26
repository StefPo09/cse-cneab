"use client";

import { useEffect, useState } from "react";

import { getPublishedEvents, type Event } from "@/lib/api";

type EventsState = {
  events: Event[] | null;
  loaded: boolean;
  now: number;
};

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
          {event.title}
        </h3>
        <p className="mt-3 whitespace-pre-line text-[15px] leading-7 text-text-secondary">
          {event.description}
        </p>
        {isPast && (
          <span className="mt-4 inline-block border border-border-subtle px-2.5 py-1 text-xs font-medium text-text-secondary">
            Eveniment încheiat
          </span>
        )}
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

  useEffect(() => {
    let isMounted = true;

    getPublishedEvents().then((events) => {
      if (isMounted) {
        setState({ events, loaded: true, now: Date.now() });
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

  return (
    <div className="space-y-14">
      <section aria-labelledby="upcoming-events-heading">
        <div className="mb-6 flex items-center gap-3">
          <span aria-hidden="true" className="size-2.5 rounded-full bg-brand-emerald ring-4 ring-brand-emerald-soft" />
          <h2
            id="upcoming-events-heading"
            className="font-serif text-2xl font-bold text-brand-navy sm:text-3xl"
          >
            Evenimente viitoare
          </h2>
        </div>
        {upcoming.length === 0 ? (
          <p className="border border-dashed border-border-subtle bg-bg-surface px-5 py-6 text-text-secondary">
            Nu sunt evenimente viitoare anunțate momentan.
          </p>
        ) : (
          <div className="grid gap-5">
            {upcoming.map((event) => (
              <EventCard key={event.id} event={event} />
            ))}
          </div>
        )}
      </section>

      {past.length > 0 && (
        <section aria-labelledby="past-events-heading">
          <div className="mb-6 flex items-center gap-3">
            <span aria-hidden="true" className="size-2.5 rounded-full bg-brand-gold ring-4 ring-brand-gold-soft" />
            <h2
              id="past-events-heading"
              className="font-serif text-2xl font-bold text-brand-navy sm:text-3xl"
            >
              Evenimente anterioare
            </h2>
          </div>
          <div className="grid gap-5">
            {past.map((event) => (
              <EventCard key={event.id} event={event} isPast />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
