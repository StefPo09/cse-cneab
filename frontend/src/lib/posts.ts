import type { Post } from "@/lib/api";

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

export function isPinned(post: Post): boolean {
  return Boolean(post.is_pinned) && !post.is_expired;
}

export function formatPostDate(value: string): string {
  return new Intl.DateTimeFormat("ro-RO", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(value));
}

/** The day of the last text change, if it is later than the publication day. */
export function updatedDate(post: Post): string | null {
  const published = post.published_at ?? post.created_at;
  const updated = post.content_updated_at;
  if (!updated || new Date(updated) <= new Date(published)) return null;
  return formatPostDate(updated) === formatPostDate(published) ? null : updated;
}
