"use client";

import { useState } from "react";

import { getPublishedPosts, type Post } from "@/lib/api";
import { PostCard } from "@/components/post-card";
import { CATEGORY_LABELS, TAG_LABELS } from "@/lib/posts";
import { normalizeSearchText } from "@/lib/search";
import { useResource } from "@/lib/use-resource";
import { LoadError } from "@/components/load-error";
import { PostCardSkeletons } from "@/components/skeleton";

export function NewsArchive({ initialPosts }: { initialPosts: Post[] | null }) {
  const { data: posts, status, refresh } = useResource(getPublishedPosts, undefined, initialPosts);
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("");
  const [tag, setTag] = useState("");

  if (!posts) {
    return status === "error" ? (
      <LoadError
        message="Noutățile nu sunt disponibile momentan. Te rugăm să încerci din nou."
        onRetry={refresh}
      />
    ) : (
      <PostCardSkeletons
        label="Se încarcă noutățile..."
        count={3}
        className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3"
      />
    );
  }

  if (posts.length === 0) {
    return (
      <p className="border border-dashed border-border-subtle bg-bg-surface px-5 py-6 text-center text-text-secondary">
        Momentan nu sunt noutăți publicate. Revino în curând!
      </p>
    );
  }

  const query = normalizeSearchText(search.trim());
  const visiblePosts = posts.filter(
    (post) =>
      (!category || post.category === category) &&
      (!tag || post.tags?.some((value) => value === tag)) &&
      normalizeSearchText(
        [post.title, post.excerpt, post.content].filter(Boolean).join(" "),
      ).includes(query),
  );
  // Only choices that would show something are offered.
  const categories = Object.entries(CATEGORY_LABELS).filter(([value]) =>
    posts.some((post) => post.category === value),
  );
  const tags = Object.entries(TAG_LABELS).filter(([value]) =>
    posts.some((post) => post.tags?.some((postTag) => postTag === value)),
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
      {visiblePosts.length === 0 ? (
        <p
          role="status"
          className="border border-dashed border-border-subtle bg-bg-surface px-5 py-6 text-center text-text-secondary"
        >
          Nu am găsit noutăți care să corespundă căutării.
        </p>
      ) : (
        <>
          <p className="sr-only" role="status" aria-live="polite">
            {visiblePosts.length}{" "}
            {visiblePosts.length === 1 ? "rezultat" : "rezultate"}
          </p>
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {visiblePosts.map((post, index) => (
              <PostCard key={post.id} post={post} eager={index === 0} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
