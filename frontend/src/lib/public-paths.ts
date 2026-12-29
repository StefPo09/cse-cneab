/** Public reads, requested both by the server renderer and by the browser. */

/** A public list address; parameters without a value are left out. */
export function publicPath(
  path: string,
  params: Record<string, string | number | null | undefined> = {},
): string {
  const query = new URLSearchParams();
  for (const [name, value] of Object.entries(params)) {
    if (value) query.set(name, String(value));
  }
  return query.size ? `/api/v1${path}?${query}` : `/api/v1${path}`;
}

/** How many news and events the homepage shows. */
const HOMEPAGE_ITEMS = 3;

export const PUBLIC_PATHS = {
  latestNews: publicPath("/posts/feed", { type: "news", active: "true", limit: HOMEPAGE_ITEMS }),
  latestEvents: publicPath("/events/feed", { when: "upcoming", limit: HOMEPAGE_ITEMS }),
  news: publicPath("/posts/feed", { type: "news" }),
  results: publicPath("/posts/feed", { type: "impact" }),
  upcomingEvents: publicPath("/events/feed", { when: "upcoming" }),
  pastEvents: publicPath("/events/feed", { when: "past" }),
  team: "/api/v1/team-members?active_only=true&limit=12",
  teamMember: (id: number) => `/api/v1/team-members/${id}`,
  teamPresentation: "/api/v1/team-presentation",
  documents: publicPath("/documents/feed"),
  faq: "/api/v1/faq",
};
