"use client";

import Link from "next/link";
import { useState } from "react";

import { EventBadges } from "@/components/event-badges";
import { EventsCalendar } from "@/components/events-calendar";
import {
  CATEGORY_LABELS,
  eventHasEnded,
  eventState,
  type EventCategory,
  type EventState,
} from "@/lib/events";
import { getPublishedEvents, type Event } from "@/lib/api";
import { formatDate, wallTime } from "@/lib/dates";
import { useResource } from "@/lib/use-resource";
import { LoadError } from "@/components/load-error";
import { EventCardSkeletons } from "@/components/skeleton";

type EventFilter = "all" | "upcoming" | "past";
type EventView = "list" | "calendar";

const DATE = { day: "numeric", month: "long", year: "numeric" } as const;
const TIME = { hour: "2-digit", minute: "2-digit" } as const;

function formatWhen(event: Event): string {
  const start = `${formatDate(event.starts_at, DATE)}, ${formatDate(event.starts_at, TIME)}`;
  if (!event.ends_at) return start;
  return event.ends_at.slice(0, 10) === event.starts_at.slice(0, 10)
    ? `${start}–${formatDate(event.ends_at, TIME)}`
    : `${formatDate(event.starts_at, DATE)} – ${formatDate(event.ends_at, DATE)}`;
}

function EventCard({ event, state }: { event: Event; state: EventState }) {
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
          {event.description}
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
}

// "Upcoming" is judged from the moment the events arrived.
async function loadEvents() {
  const events = await getPublishedEvents();
  return events && { events, now: Date.now() };
}

export function EventsList({
  initialData,
}: {
  initialData: { events: Event[]; now: number } | null;
}) {
  const { data, status, refresh } = useResource(loadEvents, undefined, initialData);
  const [filter, setFilter] = useState<EventFilter>("all");
  const [category, setCategory] = useState<EventCategory | "">("");
  const [view, setView] = useState<EventView>("list");
  const [chosenMonth, setCalendarMonth] = useState<Date | null>(null);

  if (!data) {
    return status === "error" ? (
      <LoadError
        message="Nu am putut încărca evenimentele acum. Te rugăm să revii puțin mai târziu."
        onRetry={refresh}
      />
    ) : (
      <EventCardSkeletons label="Se încarcă evenimentele..." />
    );
  }

  const today = wallTime(data.now);
  const calendarMonth =
    chosenMonth ?? new Date(today.getUTCFullYear(), today.getUTCMonth(), 1);

  const inCategory = data.events.filter(
    (event) => !category || event.category === category,
  );
  const upcoming = inCategory
    .filter((event) => !eventHasEnded(event, data.now))
    .sort((first, second) => first.starts_at.localeCompare(second.starts_at));
  const past = inCategory
    .filter((event) => eventHasEnded(event, data.now))
    .sort((first, second) => second.starts_at.localeCompare(first.starts_at));
  const usedCategories = Object.entries(CATEGORY_LABELS).filter(([value]) =>
    data.events.some((event) => event.category === value),
  );

  if (data.events.length === 0) {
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
        : inCategory;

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
            <EventCard
              key={event.id}
              event={event}
              state={eventState(event, data.now)}
            />
          ))}
        </div>
      )}
    </section>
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
              onChange={(event) =>
                setCategory(event.target.value as EventCategory | "")
              }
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
        <EventsCalendar
            events={selectedEvents}
            month={calendarMonth}
            onMonthChange={setCalendarMonth}
          />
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
