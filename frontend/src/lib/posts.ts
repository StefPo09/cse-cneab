import type { Post } from "@/lib/api";
import { formatDate, wallTime } from "@/lib/dates";

export const CATEGORY_LABELS: Record<Post["category"], string> = {
  general: "General",
  important: "Important",
  opportunity: "Oportunitate",
  event_update: "Actualizare eveniment",
};

/** The same closed list as `PostTag` in the backend. */
export const TAG_LABELS: Record<Post["tags"][number], string> = {
  burse: "Burse",
  concursuri: "Concursuri",
  examene: "Examene",
  program: "Program școlar",
  voluntariat: "Voluntariat",
  proiecte: "Proiecte",
  sport: "Sport",
  cultura: "Cultură",
};

export const MAX_TAGS = 3;

export function isPinned(post: Pick<Post, "is_pinned" | "is_expired">): boolean {
  return Boolean(post.is_pinned) && !post.is_expired;
}

/** The day of the last text change, if it is later than the publication day. */
export function updatedDate(
  post: Pick<Post, "published_at" | "created_at" | "content_updated_at">,
): string | null {
  const published = post.published_at ?? post.created_at;
  const updated = post.content_updated_at;
  if (!updated || wallTime(updated) <= wallTime(published)) return null;
  return formatDate(updated) === formatDate(published) ? null : updated;
}
