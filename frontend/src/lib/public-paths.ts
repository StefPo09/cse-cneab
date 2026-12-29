/** Public reads, requested both by the server renderer and by the browser. */
export const PUBLIC_PATHS = {
  latestNews: "/api/v1/posts?status=published&type=news&active=true&limit=3",
  news: "/api/v1/posts?status=published&type=news&limit=100",
  results: "/api/v1/posts?status=published&type=impact&limit=100",
  // No status filter: cancelled events stay public.
  events: "/api/v1/events?limit=100",
  team: "/api/v1/team-members?active_only=true&limit=12",
  teamMember: (id: number) => `/api/v1/team-members/${id}`,
  teamPresentation: "/api/v1/team-presentation",
  documents: "/api/v1/documents?public_only=true&limit=100",
  faq: "/api/v1/faq",
};
