import { cacheLife, cacheTag } from "next/cache";
import { cache } from "react";

import type { Post } from "@/lib/api";
import { PUBLIC_CACHE_LIFE } from "@/lib/server/cache-life";

const backendUrl = (process.env.BACKEND_URL ?? "http://127.0.0.1:8000").replace(
  /\/+$/,
  "",
);

/** Sends no cookies, so it only ever sees, and keeps, the public answer. */
async function fetchPost(slug: string, postType: Post["post_type"]): Promise<Post | null> {
  "use cache";
  cacheLife(PUBLIC_CACHE_LIFE);
  cacheTag("posts");

  const response = await fetch(
    `${backendUrl}/api/v1/posts/by-slug/${encodeURIComponent(slug)}?type=${postType}`,
    { cache: "no-store" },
  );
  if (response.status === 404) {
    return null;
  }
  if (!response.ok) {
    throw new Error(`Nu am putut încărca articolul (${response.status}).`);
  }
  return (await response.json()) as Post;
}

export const getPublishedPostBySlug = cache(
  async (
    slug: string,
    postType: Post["post_type"] = "news",
  ): Promise<Post | null> => {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
      return null;
    }

    return fetchPost(slug, postType);
  },
);
