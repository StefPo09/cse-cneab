import "server-only";

import { connection } from "next/server";
import { cache } from "react";

import type {
  DocumentPage,
  EventSummary,
  Page,
  PostSummary,
  TeamMember,
  TeamPresentation,
} from "@/lib/api";
import { PUBLIC_PATHS } from "@/lib/public-paths";
import { backendUrl } from "@/lib/server/backend";

/** A slow backend must not hold the page; the browser then loads the data. */
const TIMEOUT_MS = 3000;

/**
 * Anonymous on purpose: no cookie or header of the visitor is forwarded, so the
 * API answers with published content only. `null` means "load in the browser".
 */
async function read<T>(path: string): Promise<T | null> {
  // Outside `try`: this is what keeps the build from calling the API.
  await connection();
  try {
    const response = await fetch(`${backendUrl}${path}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return response.ok ? ((await response.json()) as T) : null;
  } catch {
    return null;
  }
}

type Posts = Page<PostSummary>;
type Events = Page<EventSummary>;

export const readLatestNews = cache(() => read<Posts>(PUBLIC_PATHS.latestNews));
export const readLatestEvents = cache(() => read<Events>(PUBLIC_PATHS.latestEvents));
export const readNews = cache(() => read<Posts>(PUBLIC_PATHS.news));
export const readResults = cache(() => read<Posts>(PUBLIC_PATHS.results));
export const readUpcomingEvents = cache(() => read<Events>(PUBLIC_PATHS.upcomingEvents));
export const readPastEvents = cache(() => read<Events>(PUBLIC_PATHS.pastEvents));
export const readTeam = cache(() => read<TeamMember[]>(PUBLIC_PATHS.team));
export const readTeamMember = cache((id: number) => read<TeamMember>(PUBLIC_PATHS.teamMember(id)));
export const readTeamPresentation = cache(() =>
  read<TeamPresentation>(PUBLIC_PATHS.teamPresentation),
);
export const readDocuments = cache(() => read<DocumentPage>(PUBLIC_PATHS.documents));
