"use client";

import { useEffect, useState } from "react";

import { getPublishedPosts, type Post } from "@/lib/api";
import { PostCard } from "@/components/post-card";

export function NewsArchive() {
  const [result, setResult] = useState<{
    loaded: boolean;
    posts: Post[] | null;
  }>({ loaded: false, posts: null });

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

  return (
    <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {result.posts.map((post) => (
        <PostCard key={post.id} post={post} />
      ))}
    </div>
  );
}
