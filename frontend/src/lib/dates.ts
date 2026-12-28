/**
 * Public dates are rendered on the server and again in the browser, which may
 * be in another time zone. Both must get the same result.
 *
 * The API sends dates without a zone, meaning Romanian wall-clock time.
 * `wallTime` keeps that time in the UTC fields of the returned `Date`, so read
 * it only with `getUTC*` methods or `formatDate`.
 */
const SITE_TIME_ZONE = "Europe/Bucharest";

const zoned = /(?:Z|[+-]\d{2}:?\d{2})$/i;

export function wallTime(value: string | number): Date {
  if (typeof value === "string" && !zoned.test(value)) {
    return new Date(`${value}Z`);
  }
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", {
      timeZone: SITE_TIME_ZONE,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    })
      .formatToParts(new Date(value))
      .map((part) => [part.type, part.value]),
  );
  return new Date(
    `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}:${parts.second}Z`,
  );
}

export function formatDate(
  value: string,
  options: Intl.DateTimeFormatOptions = { day: "numeric", month: "long", year: "numeric" },
): string {
  return new Intl.DateTimeFormat("ro-RO", { ...options, timeZone: "UTC" }).format(wallTime(value));
}
