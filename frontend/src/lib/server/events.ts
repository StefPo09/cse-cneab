import { cache } from "react";

import type { Event } from "@/lib/api";
import { backendUrl } from "@/lib/server/backend";

export const getPublishedEventBySlug = cache(
  async (slug: string): Promise<Event | null> => {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
      return null;
    }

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
  },
);
