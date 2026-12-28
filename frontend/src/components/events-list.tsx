"use client";

import Link from "next/link";
import { useCallback, useState } from "react";

import { EventsCalendar } from "@/components/events-calendar";
import { getEventsPage, type EventSummary, type Page } from "@/lib/api";
import { formatDate, wallTime } from "@/lib/dates";
import { useFeed, type Feed } from "@/lib/use-feed";
import { useResource } from "@/lib/use-resource";
import { LoadError } from "@/components/load-error";
import { LoadMore } from "@/components/load-more";
import { EventCardSkeletons } from "@/components/skeleton";

type EventFilter = "all" | "upcoming" | "past";
type EventView = "list" | "calendar";

function EventCard({ event, isPast = false }: { event: EventSummary; isPast?: boolean }) {
  const startsAt = wallTime(event.starts_at);
  const endsAt = event.ends_at ? wallTime(event.ends_at) : null;

  return (
    <article
      className={`brand-card grid gap-5 bg-bg-surface p-5 sm:grid-cols-[88px_1fr] sm:items-start ${
        isPast ? "opacity-85" : ""
      }`}
    >
      <time
        dateTime={event.starts_at}
        className="flex min-h-20 flex-row items-center gap-3 bg-brand-navy px-4 py-3 text-white sm:flex-col sm:justify-center sm:gap-0 sm:px-3"
      >
        <span className="font-serif text-3xl font-bold leading-none">
          {startsAt.getUTCDate()}
        </span>
        <span className="text-sm font-semibold uppercase text-brand-gold">
          {formatDate(event.starts_at, { month: "short" })}
        </span>
        <span className="text-xs text-white/75">{startsAt.getUTCFullYear()}</span>
      </time>

      <div className="min-w-0">
        <p className="text-sm font-semibold text-brand-emerald">
          {event.ends_at && endsAt && endsAt.toISOString().slice(0, 10) !== startsAt.toISOString().slice(0, 10)
            ? `${formatDate(event.starts_at)} – ${formatDate(event.ends_at)}`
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
          {event.summary}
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

const loadUpcoming = (cursor: string | null) => getEventsPage({ when: "upcoming", cursor });
const loadPast = (cursor: string | null) => getEventsPage({ when: "past", cursor });

/** Every event of a month: the calendar cannot show a part of one. */
async function loadMonth(month: string) {
  const events: EventSummary[] = [];
  let cursor: string | null = null;
  do {
    const page: Awaited<ReturnType<typeof getEventsPage>> = await getEventsPage({
      month,
      cursor,
      limit: 100,
    });
    if (!page) return null;
    events.push(...page.items);
    cursor = page.next_cursor;
  } while (cursor);
  // "Upcoming" is judged from the moment the events arrived.
  return { events, now: Date.now() };
}

function isOver(event: EventSummary, now: number): boolean {
  return wallTime(event.ends_at ?? event.starts_at).getTime() < wallTime(now).getTime();
}

function MonthCalendar({
  filter,
  month,
  onMonthChange,
}: {
  filter: EventFilter;
  month: Date;
  onMonthChange: (month: Date) => void;
}) {
  const key = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, "0")}`;
  const load = useCallback(() => loadMonth(key), [key]);
  const { data, status, refresh } = useResource(load);
  const events =
    data?.events.filter(
      (event) => filter === "all" || isOver(event, data.now) === (filter === "past"),
    ) ?? [];

  return (
    <div className="grid gap-4">
      <EventsCalendar
        events={events}
        month={month}
        onMonthChange={onMonthChange}
        loading={!data}
      />
      {status === "error" && !data && (
        <LoadError
          message="Nu am putut încărca evenimentele lunii. Te rugăm să încerci din nou."
          onRetry={refresh}
        />
      )}
    </div>
  );
}

function EventSection({
  title,
  feed,
  isPast,
}: {
  title: string;
  feed: Feed<EventSummary, unknown>;
  isPast: boolean;
}) {
  const events = feed.items ?? [];
  return (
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
      <LoadMore
        feed={feed}
        label={isPast ? "Încarcă mai multe evenimente anterioare" : "Încarcă mai multe evenimente viitoare"}
      />
    </section>
  );
}

/** Read only when the calendar is opened, so never while prerendering. */
function currentMonth(): Date {
  const today = wallTime(Date.now());
  return new Date(today.getUTCFullYear(), today.getUTCMonth(), 1);
}

export function EventsList({
  initialUpcoming,
  initialPast,
}: {
  initialUpcoming: Page<EventSummary> | null;
  initialPast: Page<EventSummary> | null;
}) {
  const upcoming = useFeed(loadUpcoming, initialUpcoming);
  const past = useFeed(loadPast, initialPast);
  const [filter, setFilter] = useState<EventFilter>("all");
  const [view, setView] = useState<EventView>("list");
  const [chosenMonth, setCalendarMonth] = useState<Date | null>(null);

  if (!upcoming.items || !past.items) {
    return upcoming.status === "error" || past.status === "error" ? (
      <LoadError
        message="Nu am putut încărca evenimentele acum. Te rugăm să revii puțin mai târziu."
        onRetry={() => {
          void upcoming.refresh();
          void past.refresh();
        }}
      />
    ) : (
      <EventCardSkeletons label="Se încarcă evenimentele..." />
    );
  }

  if (upcoming.items.length === 0 && past.items.length === 0) {
    return (
      <p className="border border-dashed border-border-subtle bg-bg-surface px-5 py-8 text-center text-text-secondary">
        Momentan nu există evenimente publicate. Revino în curând!
      </p>
    );
  }

  return (
    <div className="motion-fade space-y-8">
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
        <MonthCalendar
          filter={filter}
          month={chosenMonth ?? currentMonth()}
          onMonthChange={setCalendarMonth}
        />
      ) : (
        <div className="space-y-14">
          {filter !== "past" && (
            <EventSection title="Evenimente viitoare" feed={upcoming} isPast={false} />
          )}
          {(filter === "past" || (filter === "all" && past.items.length > 0)) && (
            <EventSection title="Evenimente anterioare" feed={past} isPast />
          )}
        </div>
      )}
    </div>
  );
}
