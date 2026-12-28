import { cacheLife, cacheTag } from "next/cache";
import { cache } from "react";

import type { Event } from "@/lib/api";
import { PUBLIC_CACHE_LIFE } from "@/lib/server/cache-life";

const backendUrl = (process.env.BACKEND_URL ?? "http://127.0.0.1:8000").replace(
  /\/+$/,
  "",
);

/** Sends no cookies, so it only ever sees, and keeps, the public answer. */
async function fetchEvent(slug: string): Promise<Event | null> {
  "use cache";
  cacheLife(PUBLIC_CACHE_LIFE);
  cacheTag("events");

  const response = await fetch(
    `${backendUrl}/api/v1/events/by-slug/${encodeURIComponent(slug)}`,
    { cache: "no-store" },
  );
  if (response.status === 404) {
    return null;
  }
  if (!response.ok) {
    throw new Error(`Nu am putut încărca evenimentul (${response.status}).`);
  }
  return (await response.json()) as Event;
}

export const getPublishedEventBySlug = cache(
  async (slug: string): Promise<Event | null> => {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
      return null;
    }

    return fetchEvent(slug);
  },
);
