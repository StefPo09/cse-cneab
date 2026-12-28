"use client";

import { useEffect, useState } from "react";

import { PostCard } from "@/components/post-card";
import { getPublishedImpactPosts, type Post } from "@/lib/api";

export function ResultsArchive() {
  const [result, setResult] = useState<{
    loaded: boolean;
    posts: Post[] | null;
  }>({ loaded: false, posts: null });

  useEffect(() => {
    let active = true;
    getPublishedImpactPosts().then((posts) => {
      if (active) setResult({ loaded: true, posts });
    });
    return () => {
      active = false;
    };
  }, []);

  if (!result.loaded) {
    return (
      <p role="status" className="text-center text-text-secondary">
        Se încarcă rezultatele...
      </p>
    );
  }

  if (result.posts === null) {
    return (
      <p
        role="status"
        className="border border-dashed border-border-subtle bg-bg-surface px-5 py-6 text-center text-text-secondary"
      >
        Rezultatele nu sunt disponibile momentan. Te rugăm să încerci din nou.
      </p>
    );
  }

  if (result.posts.length === 0) {
    return (
      <p className="border border-dashed border-border-subtle bg-bg-surface px-5 py-6 text-center text-text-secondary">
        Rezultatele proiectelor vor apărea aici pe măsură ce sunt publicate.
      </p>
    );
  }

  return (
    <div className="motion-fade grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {result.posts.map((post) => (
        <PostCard key={post.id} post={post} />
      ))}
    </div>
  );
}
