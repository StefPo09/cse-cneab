import type { Event } from "@/lib/api";

/*
 * Event times are Romanian wall-clock times without an offset ("2035-05-10T10:00:00").
 * They are shown exactly as written, whatever the time zone of the server or the
 * visitor, and converted to instants only to compare them or export them.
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

/** A Date whose UTC fields hold the wall-clock time, for formatting. */
export function wallClock(value: string): Date {
  const [year, month, day, hour = 0, minute = 0, second = 0] = value
    .split(/\D+/)
    .map(Number);
  return new Date(Date.UTC(year, month - 1, day, hour, minute, second));
}

export function formatWallClock(
  value: string,
  options: Intl.DateTimeFormatOptions,
): string {
  return new Intl.DateTimeFormat("ro-RO", { ...options, timeZone: "UTC" }).format(
    wallClock(value),
  );
}

export function formatEventDateTime(value: string): string {
  return formatWallClock(value, { dateStyle: "full", timeStyle: "short" });
}

function lastSunday(year: number, month: number, hour: number): number {
  const last = new Date(Date.UTC(year, month + 1, 0, hour));
  return last.getTime() - last.getUTCDay() * 24 * 60 * 60 * 1000;
}

/** The instant at which clocks in Romania show this time. */
export function eventInstant(value: string): Date {
  const wall = wallClock(value);
  const year = wall.getUTCFullYear();
  // Summer time runs from 03:00 on the last Sunday of March to 04:00 on the
  // last Sunday of October, local time.
  const summer =
    wall.getTime() >= lastSunday(year, 2, 3) &&
    wall.getTime() < lastSunday(year, 9, 4);
  return new Date(wall.getTime() - (summer ? 3 : 2) * 60 * 60 * 1000);
}

/** Without an end time, an event lasts until the end of its first day. */
export function eventHasEnded(event: Event, now: number = Date.now()): boolean {
  const end = event.ends_at ?? `${event.starts_at.slice(0, 10)}T23:59:59`;
  return eventInstant(end).getTime() < now;
}

export function eventState(event: Event, now: number = Date.now()): EventState {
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
