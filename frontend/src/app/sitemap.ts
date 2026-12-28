import type { MetadataRoute } from "next";

import type { EventSummary, Page, PostSummary, TeamMember } from "@/lib/api";
import { absoluteSiteUrl } from "@/lib/site";

const backendUrl = (process.env.BACKEND_URL ?? "http://127.0.0.1:8000").replace(
  /\/+$/,
  "",
);

async function getPublicItems<T>(path: string): Promise<T[]> {
  const response = await fetch(`${backendUrl}/api/v1${path}`, {
    cache: "no-store",
  });
  if (!response.ok) {
    throw new Error(`Nu am putut încărca sitemap-ul (${response.status}).`);
  }
  return response.json() as Promise<T[]>;
}

/** Every item of a feed, a page at a time; summaries carry no article bodies. */
async function getFeed<T>(path: string): Promise<T[]> {
  const items: T[] = [];
  let cursor: string | null = null;
  do {
    const next: string = cursor ? `&cursor=${encodeURIComponent(cursor)}` : "";
    const response = await fetch(`${backendUrl}/api/v1${path}?limit=100${next}`, {
      cache: "no-store",
    });
    if (!response.ok) {
      throw new Error(`Nu am putut încărca sitemap-ul (${response.status}).`);
    }
    const page = (await response.json()) as Page<T>;
    items.push(...page.items);
    cursor = page.next_cursor;
  } while (cursor);
  return items;
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [posts, events, members] = await Promise.all([
    getFeed<PostSummary>("/posts/feed"),
    getFeed<EventSummary>("/events/feed"),
    getPublicItems<TeamMember>("/team-members?active_only=true&limit=100"),
  ]);

  const publicPages: MetadataRoute.Sitemap = [
    { url: absoluteSiteUrl("/"), changeFrequency: "weekly", priority: 1 },
    { url: absoluteSiteUrl("/noutati"), changeFrequency: "weekly", priority: 0.8 },
    { url: absoluteSiteUrl("/rezultate"), changeFrequency: "weekly", priority: 0.7 },
    { url: absoluteSiteUrl("/evenimente"), changeFrequency: "weekly", priority: 0.8 },
    { url: absoluteSiteUrl("/implica-te"), changeFrequency: "monthly", priority: 0.7 },
    { url: absoluteSiteUrl("/echipa"), changeFrequency: "monthly", priority: 0.6 },
    { url: absoluteSiteUrl("/sondaje"), changeFrequency: "weekly", priority: 0.6 },
    { url: absoluteSiteUrl("/documente"), changeFrequency: "monthly", priority: 0.6 },
    { url: absoluteSiteUrl("/confidentialitate"), changeFrequency: "yearly", priority: 0.3 },
  ];

  return [
    ...publicPages,
    ...posts.map((post) => ({
      url: absoluteSiteUrl(
        `/${post.post_type === "impact" ? "rezultate" : "noutati"}/${post.slug}`,
      ),
      lastModified: post.updated_at,
      changeFrequency: "monthly" as const,
      priority: 0.7,
    })),
    ...events.map((event) => ({
      url: absoluteSiteUrl(`/evenimente/${event.slug}`),
      lastModified: event.updated_at,
      changeFrequency: "monthly" as const,
      priority: 0.7,
    })),
    ...members.map((member) => ({
      url: absoluteSiteUrl(`/echipa/${member.id}`),
      lastModified: member.updated_at,
      changeFrequency: "monthly" as const,
      priority: 0.5,
    })),
  ];
}
