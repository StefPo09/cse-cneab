"use client";

import { PostCard } from "@/components/post-card";
import { getPublishedImpactPosts, type Post } from "@/lib/api";
import { useResource } from "@/lib/use-resource";
import { LoadError } from "@/components/load-error";
import { PostCardSkeletons } from "@/components/skeleton";

export function ResultsArchive({ initialPosts }: { initialPosts: Post[] | null }) {
  const { data: posts, status, refresh } = useResource(
    getPublishedImpactPosts,
    undefined,
    initialPosts,
  );

  if (!posts) {
    return status === "error" ? (
      <LoadError
        message="Rezultatele nu sunt disponibile momentan. Te rugăm să încerci din nou."
        onRetry={refresh}
      />
    ) : (
      <PostCardSkeletons
        label="Se încarcă rezultatele..."
        count={3}
        className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3"
      />
    );
  }

  if (posts.length === 0) {
    return (
      <p className="border border-dashed border-border-subtle bg-bg-surface px-5 py-6 text-center text-text-secondary">
        Rezultatele proiectelor vor apărea aici pe măsură ce sunt publicate.
      </p>
    );
  }

  return (
    <div className="motion-fade grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {posts.map((post, index) => (
        <PostCard key={post.id} post={post} eager={index === 0} />
      ))}
    </div>
  );
}
