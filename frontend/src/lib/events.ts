import type { Event } from "@/lib/api";
import { formatDate, wallTime } from "@/lib/dates";

/*
 * Event times are Romanian wall-clock times without an offset ("2035-05-10T10:00:00").
 * `lib/dates` shows them as written; they become instants only to be compared
 * or exported.
 */

export const EVENT_TIME_ZONE = "Europe/Bucharest";

export const CATEGORY_LABELS = {
  cultural: "Cultural",
  educational: "Educațional",
  volunteering: "Voluntariat",
  competition: "Competiție",
  sports: "Sport",
  community: "Consiliu și comunitate",
} as const;

export type EventCategory = keyof typeof CATEGORY_LABELS;

export type EventState = "upcoming" | "ongoing" | "completed" | "cancelled";

export const STATE_LABELS: Record<EventState, string> = {
  upcoming: "Urmează",
  ongoing: "În desfășurare",
  completed: "Încheiat",
  cancelled: "Anulat",
};

export function formatEventDateTime(value: string): string {
  return formatDate(value, { dateStyle: "full", timeStyle: "short" });
}

function lastSunday(year: number, month: number, hour: number): number {
  const last = new Date(Date.UTC(year, month + 1, 0, hour));
  return last.getTime() - last.getUTCDay() * 24 * 60 * 60 * 1000;
}

/** The instant at which clocks in Romania show this time. */
export function eventInstant(value: string): Date {
  const wall = wallTime(value);
  const year = wall.getUTCFullYear();
  // Summer time runs from 03:00 on the last Sunday of March to 04:00 on the
  // last Sunday of October, local time.
  const summer =
    wall.getTime() >= lastSunday(year, 2, 3) &&
    wall.getTime() < lastSunday(year, 9, 4);
  return new Date(wall.getTime() - (summer ? 3 : 2) * 60 * 60 * 1000);
}

/** Without an end time, an event lasts until the end of its first day. */
export function eventHasEnded(
  event: Pick<Event, "starts_at" | "ends_at">,
  now: number = Date.now(),
): boolean {
  const end = event.ends_at ?? `${event.starts_at.slice(0, 10)}T23:59:59`;
  return eventInstant(end).getTime() < now;
}

export function eventState(
  event: Pick<Event, "starts_at" | "ends_at" | "status">,
  now: number = Date.now(),
): EventState {
  if (event.status === "cancelled") return "cancelled";
  if (eventHasEnded(event, now)) return "completed";
  return eventInstant(event.starts_at).getTime() > now ? "upcoming" : "ongoing";
}

export function registrationDeadlinePassed(
  event: Event,
  now: number = Date.now(),
): boolean {
  return Boolean(
    event.registration_deadline &&
      eventInstant(event.registration_deadline).getTime() < now,
  );
}
