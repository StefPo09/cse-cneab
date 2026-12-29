/** Server cache tags, one per kind of public content (reference/public-caching.md). */
export const CACHE_TAGS = [
  "posts",
  "events",
  "team-members",
  "team-presentation",
  "documents",
  "faq",
] as const;

export type CacheTag = (typeof CACHE_TAGS)[number];
