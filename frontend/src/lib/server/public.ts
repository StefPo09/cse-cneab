import "server-only";

import { cacheLife, cacheTag } from "next/cache";
import { connection } from "next/server";
import { cache } from "react";

import type {
  DocumentPage,
  EventPage,
  Faq,
  PostPage,
  TeamMember,
  TeamPresentation,
} from "@/lib/api";
import type { CacheTag } from "@/lib/cache-tags";
import { PUBLIC_PATHS } from "@/lib/public-paths";
import { backendUrl } from "@/lib/server/backend";
import { PUBLIC_CACHE_LIFE } from "@/lib/server/cache-life";

/** A slow backend must not hold the page; the browser then loads the data. */
const TIMEOUT_MS = 3000;

/** Throws on failure, so that only a successful answer is ever cached. */
async function fetchPublic<T>(path: string, tag: CacheTag): Promise<T> {
  "use cache";
  cacheLife(PUBLIC_CACHE_LIFE);
  cacheTag(tag);

  const response = await fetch(`${backendUrl}${path}`, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`Nu am putut încărca datele (${response.status}).`);
  return (await response.json()) as T;
}

/**
 * Anonymous on purpose: no cookie or header of the visitor is forwarded, so the
 * API answers with published content only. `null` means "load in the browser".
 */
async function read<T>(path: string, tag: CacheTag): Promise<T | null> {
  // Outside `try`: this is what keeps the build from calling the API.
  await connection();
  try {
    return await fetchPublic<T>(path, tag);
  } catch {
    return null;
  }
}

type Posts = PostPage;

/** "Upcoming" is judged from this visit, not from when the copy was made. */
async function readEventPage(path: string) {
  const page = await read<EventPage>(path, "events");
  return page && { ...page, now: Date.now() };
}

export const readLatestNews = cache(() => read<Posts>(PUBLIC_PATHS.latestNews, "posts"));
export const readLatestEvents = cache(() => readEventPage(PUBLIC_PATHS.latestEvents));
export const readNews = cache(() => read<Posts>(PUBLIC_PATHS.news, "posts"));
export const readResults = cache(() => read<Posts>(PUBLIC_PATHS.results, "posts"));
export const readUpcomingEvents = cache(() => readEventPage(PUBLIC_PATHS.upcomingEvents));
export const readPastEvents = cache(() => readEventPage(PUBLIC_PATHS.pastEvents));
export const readTeam = cache(() => read<TeamMember[]>(PUBLIC_PATHS.team, "team-members"));
export const readTeamMember = cache((id: number) =>
  read<TeamMember>(PUBLIC_PATHS.teamMember(id), "team-members"),
);
export const readTeamPresentation = cache(() =>
  read<TeamPresentation>(PUBLIC_PATHS.teamPresentation, "team-presentation"),
);
export const readDocuments = cache(() => read<DocumentPage>(PUBLIC_PATHS.documents, "documents"));
export const readFaqs = cache(() => read<Faq[]>(PUBLIC_PATHS.faq, "faq"));
