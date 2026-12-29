import type { MetadataRoute } from "next";
import { cacheLife, cacheTag } from "next/cache";
import { connection } from "next/server";

import type { Event, Post, TeamMember } from "@/lib/api";
import type { CacheTag } from "@/lib/cache-tags";
import { backendUrl } from "@/lib/server/backend";
import { PUBLIC_CACHE_LIFE } from "@/lib/server/cache-life";
import { absoluteSiteUrl } from "@/lib/site";

async function getPublicItems<T>(path: string, tag: CacheTag): Promise<T[]> {
  "use cache";
  cacheLife(PUBLIC_CACHE_LIFE);
  cacheTag(tag);

  const response = await fetch(`${backendUrl}/api/v1${path}`);
  if (!response.ok) {
    throw new Error(`Nu am putut încărca sitemap-ul (${response.status}).`);
  }
  return response.json() as Promise<T[]>;
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  // Built on request: the production build must not need the API.
  await connection();
  const [posts, events, members] = await Promise.all([
    getPublicItems<Post>("/posts?status=published&limit=100", "posts"),
    getPublicItems<Event>("/events?status=published&limit=100", "events"),
    getPublicItems<TeamMember>("/team-members?active_only=true&limit=100", "team-members"),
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
    { url: absoluteSiteUrl("/intrebari-frecvente"), changeFrequency: "monthly", priority: 0.6 },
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
