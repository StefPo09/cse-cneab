"use client";

import Link from "next/link";
import { memo, useCallback, useState } from "react";

import { EventBadges } from "@/components/event-badges";
import { EventsCalendar } from "@/components/events-calendar";
import {
  CATEGORY_LABELS,
  eventHasEnded,
  eventState,
  type EventCategory,
  type EventState,
} from "@/lib/events";
import { getEventsPage, type EventPage, type EventSummary } from "@/lib/api";
import { formatDate, wallTime } from "@/lib/dates";
import { useFeed, type Feed } from "@/lib/use-feed";
import { useResource } from "@/lib/use-resource";
import { LoadError } from "@/components/load-error";
import { LoadMore } from "@/components/load-more";
import { EventCardSkeletons } from "@/components/skeleton";

type EventFilter = "all" | "upcoming" | "past";
type EventView = "list" | "calendar";

const DATE = { day: "numeric", month: "long", year: "numeric" } as const;
const TIME = { hour: "2-digit", minute: "2-digit" } as const;

function formatWhen(event: EventSummary): string {
  const start = `${formatDate(event.starts_at, DATE)}, ${formatDate(event.starts_at, TIME)}`;
  if (!event.ends_at) return start;
  return event.ends_at.slice(0, 10) === event.starts_at.slice(0, 10)
    ? `${start}–${formatDate(event.ends_at, TIME)}`
    : `${formatDate(event.starts_at, DATE)} – ${formatDate(event.ends_at, DATE)}`;
}

// Memoised: filtering or loading more must not render the cards already shown.
const EventCard = memo(function EventCard({
  event,
  state,
}: {
  event: EventSummary;
  state: EventState;
}) {
  const startsAt = wallTime(event.starts_at);

  return (
    <article
      className={`brand-card grid gap-5 bg-bg-surface p-5 sm:grid-cols-[88px_1fr] sm:items-start ${
        state === "completed" ? "opacity-85" : ""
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
        <EventBadges event={event} state={state} />
        <p className="mt-3 text-sm font-semibold text-brand-emerald">
          {formatWhen(event)}
          {event.location ? ` · ${event.location}` : ""}
        </p>
        <h3 className="mt-2 font-serif text-2xl font-semibold leading-snug text-brand-navy">
          <Link
            href={`/evenimente/${event.slug}`}
            className={`transition hover:text-brand-emerald ${
              state === "cancelled" ? "line-through" : ""
            }`}
          >
            {event.title}
          </Link>
        </h3>
        <p className="mt-3 line-clamp-3 whitespace-pre-line text-[15px] leading-7 text-text-secondary">
          {event.summary}
        </p>
        <Link
          href={`/evenimente/${event.slug}`}
          className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-brand-emerald hover:text-brand-navy"
        >
          Detalii despre eveniment <span aria-hidden="true">→</span>
        </Link>
      </div>
    </article>
  );
});

/** Every event of a month: the calendar cannot show a part of one. */
async function loadMonth(month: string, category: string) {
  const events: EventSummary[] = [];
  let cursor: string | null = null;
  do {
    const page: EventPage | null = await getEventsPage({ month, category, cursor, limit: 100 });
    if (!page) return null;
    events.push(...page.items);
    cursor = page.next_cursor;
  } while (cursor);
  // "Upcoming" is judged from the moment the events arrived.
  return { events, now: Date.now() };
}

function isOver(event: EventSummary, now: number): boolean {
  return eventHasEnded(event, now);
}

function MonthCalendar({
  filter,
  category,
  month,
  onMonthChange,
}: {
  filter: EventFilter;
  category: string;
  month: Date;
  onMonthChange: (month: Date) => void;
}) {
  const key = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, "0")}`;
  const load = useCallback(() => loadMonth(key, category), [key, category]);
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
  feed: Feed<EventSummary, EventPage>;
  isPast: boolean;
}) {
  const events = feed.items ?? [];
  const now = feed.first?.now;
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
            <EventCard key={event.id} event={event} state={eventState(event, now)} />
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
  initialUpcoming: EventPage | null;
  initialPast: EventPage | null;
}) {
  const [category, setCategory] = useState<EventCategory | "">("");
  const loadUpcoming = useCallback(
    (cursor: string | null) => getEventsPage({ when: "upcoming", category, cursor }),
    [category],
  );
  const loadPast = useCallback(
    (cursor: string | null) => getEventsPage({ when: "past", category, cursor }),
    [category],
  );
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

  if (!category && !upcoming.stale && upcoming.items.length === 0 && past.items.length === 0) {
    return (
      <p className="border border-dashed border-border-subtle bg-bg-surface px-5 py-8 text-center text-text-secondary">
        Momentan nu există evenimente publicate. Revino în curând!
      </p>
    );
  }

  const usedCategories = Object.entries(CATEGORY_LABELS).filter(([value]) =>
    upcoming.first?.categories?.some((used) => used === value),
  );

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
        {usedCategories.length > 0 && (
          <label className="flex items-center gap-2 text-sm font-semibold text-brand-navy">
            Categorie
            <select
              value={category}
              onChange={(event) => setCategory(event.target.value as EventCategory | "")}
              className="border border-border-subtle bg-bg-surface px-3 py-2 text-sm font-medium"
            >
              <option value="">Toate categoriile</option>
              {usedCategories.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        )}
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
          category={category}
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
