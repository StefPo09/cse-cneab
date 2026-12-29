"use client";

import { useCallback, useState } from "react";

import { getNewsPage, type PostPage } from "@/lib/api";
import { PostCard } from "@/components/post-card";
import { useDebounced } from "@/lib/use-debounced";
import { useFeed } from "@/lib/use-feed";
import { CATEGORY_LABELS, TAG_LABELS } from "@/lib/posts";
import { LoadError } from "@/components/load-error";
import { LoadMore } from "@/components/load-more";
import { PostCardSkeletons } from "@/components/skeleton";

export function NewsArchive({ initialPage }: { initialPage: PostPage | null }) {
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [tag, setTag] = useState("");
  const query = useDebounced(search.trim());
  const load = useCallback(
    (cursor: string | null) => getNewsPage({ search: query, category, tag }, cursor),
    [query, category, tag],
  );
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
  const filtered = Boolean(query || category || tag);
  if (!posts && !filtered) return feed.status === "error" ? unavailable : skeletons;

  if (posts?.length === 0 && !filtered && !search && !feed.stale) {
    return (
      <p className="border border-dashed border-border-subtle bg-bg-surface px-5 py-6 text-center text-text-secondary">
        Momentan nu sunt noutăți publicate. Revino în curând!
      </p>
    );
  }

  // Only choices that would show something are offered.
  const categories = Object.entries(CATEGORY_LABELS).filter(([value]) =>
    feed.first?.categories?.some((used) => used === value),
  );
  const tags = Object.entries(TAG_LABELS).filter(([value]) =>
    feed.first?.tags?.some((used) => used === value),
  );
  const fieldStyle =
    "w-full border border-border-subtle bg-bg-surface px-4 py-3 font-normal outline-none transition placeholder:text-text-secondary focus:border-brand-emerald focus:ring-2 focus:ring-brand-emerald/15";

  return (
    <div className="motion-fade">
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-end">
        <label className="grid flex-1 gap-2 text-sm font-semibold text-brand-navy sm:min-w-64 sm:max-w-xl">
          Caută în noutăți
          <input
            type="search"
            value={search}
            maxLength={100}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Cuvânt din titlu sau articol"
            className={fieldStyle}
          />
        </label>
        {categories.length > 0 && (
          <label className="grid gap-2 text-sm font-semibold text-brand-navy sm:w-56">
            Categorie
            <select value={category} onChange={(event) => setCategory(event.target.value)} className={fieldStyle}>
              <option value="">Toate categoriile</option>
              {categories.map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </label>
        )}
        {tags.length > 0 && (
          <label className="grid gap-2 text-sm font-semibold text-brand-navy sm:w-56">
            Etichetă
            <select value={tag} onChange={(event) => setTag(event.target.value)} className={fieldStyle}>
              <option value="">Toate etichetele</option>
              {tags.map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </label>
        )}
      </div>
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
            {posts.map((post, index) => (
              <PostCard key={post.id} post={post} eager={index === 0} />
            ))}
          </div>
          <LoadMore feed={feed} label="Încarcă mai multe noutăți" />
        </div>
      )}
    </div>
  );
}
