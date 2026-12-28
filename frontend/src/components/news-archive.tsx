"use client";

import { useCallback, useState } from "react";

import { getNewsPage, type Page, type PostSummary } from "@/lib/api";
import { PostCard } from "@/components/post-card";
import { useDebounced } from "@/lib/use-debounced";
import { useFeed } from "@/lib/use-feed";
import { LoadError } from "@/components/load-error";
import { LoadMore } from "@/components/load-more";
import { PostCardSkeletons } from "@/components/skeleton";

export function NewsArchive({ initialPage }: { initialPage: Page<PostSummary> | null }) {
  const [search, setSearch] = useState("");
  const query = useDebounced(search.trim());
  const load = useCallback((cursor: string | null) => getNewsPage(query, cursor), [query]);
  const feed = useFeed(load, initialPage);
  const posts = feed.items;

  const unavailable = (
    <LoadError
      message="Noutățile nu sunt disponibile momentan. Te rugăm să încerci din nou."
      onRetry={feed.refresh}
    />
  );
  const skeletons = (
    <PostCardSkeletons
      label="Se încarcă noutățile..."
      count={3}
      className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3"
    />
  );

  // The search box appears with the first answer and then stays.
  if (!posts && !query) return feed.status === "error" ? unavailable : skeletons;

  if (posts?.length === 0 && !query && !search && !feed.stale) {
    return (
      <p className="border border-dashed border-border-subtle bg-bg-surface px-5 py-6 text-center text-text-secondary">
        Momentan nu sunt noutăți publicate. Revino în curând!
      </p>
    );
  }

  return (
    <div className="motion-fade">
      <label className="mb-6 grid gap-2 text-sm font-semibold text-brand-navy">
        Caută în noutăți
        <input
          type="search"
          value={search}
          maxLength={100}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Cuvânt din titlu sau articol"
          className="w-full border border-border-subtle bg-bg-surface px-4 py-3 font-normal outline-none transition placeholder:text-text-secondary focus:border-brand-emerald focus:ring-2 focus:ring-brand-emerald/15 sm:max-w-xl"
        />
      </label>
      {feed.status === "error" ? (
        unavailable
      ) : !posts ? (
        skeletons
      ) : posts.length === 0 ? (
        <p
          role="status"
          className="border border-dashed border-border-subtle bg-bg-surface px-5 py-6 text-center text-text-secondary"
        >
          {feed.stale ? "Se caută..." : "Nu am găsit noutăți care să corespundă căutării."}
        </p>
      ) : (
        <div aria-busy={feed.stale}>
          <p className="sr-only" role="status" aria-live="polite">
            {posts.length} {posts.length === 1 ? "rezultat afișat" : "rezultate afișate"}
          </p>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {posts.map((post) => (
              <PostCard key={post.id} post={post} />
            ))}
          </div>
          <LoadMore feed={feed} label="Încarcă mai multe noutăți" />
        </div>
      )}
    </div>
  );
}
