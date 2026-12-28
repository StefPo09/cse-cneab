"use client";

import { useEffect, useState } from "react";

import { getPublishedPosts, type Post } from "@/lib/api";
import { PostCard } from "@/components/post-card";
import { normalizeSearchText } from "@/lib/search";

export function NewsArchive() {
  const [result, setResult] = useState<{
    loaded: boolean;
    posts: Post[] | null;
  }>({ loaded: false, posts: null });
  const [search, setSearch] = useState("");

  useEffect(() => {
    let active = true;
    getPublishedPosts().then((posts) => {
      if (active) setResult({ loaded: true, posts });
    });
    return () => {
      active = false;
    };
  }, []);

  if (!result.loaded) {
    return (
      <p role="status" className="text-center text-text-secondary">
        Se încarcă noutățile...
      </p>
    );
  }

  if (result.posts === null) {
    return (
      <p role="status" className="border border-dashed border-border-subtle bg-bg-surface px-5 py-6 text-center text-text-secondary">
        Noutățile nu sunt disponibile momentan. Te rugăm să încerci din nou.
      </p>
    );
  }

  if (result.posts.length === 0) {
    return (
      <p className="border border-dashed border-border-subtle bg-bg-surface px-5 py-6 text-center text-text-secondary">
        Momentan nu sunt noutăți publicate. Revino în curând!
      </p>
    );
  }

  const query = normalizeSearchText(search.trim());
  const visiblePosts = result.posts.filter((post) =>
    normalizeSearchText(
      [post.title, post.excerpt, post.content].filter(Boolean).join(" "),
    ).includes(query),
  );

  return (
    <div className="motion-fade">
      <label className="mb-6 grid gap-2 text-sm font-semibold text-brand-navy">
        Caută în noutăți
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Cuvânt din titlu sau articol"
          className="w-full border border-border-subtle bg-bg-surface px-4 py-3 font-normal outline-none transition placeholder:text-text-secondary focus:border-brand-emerald focus:ring-2 focus:ring-brand-emerald/15 sm:max-w-xl"
        />
      </label>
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
            {visiblePosts.map((post) => (
              <PostCard key={post.id} post={post} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
