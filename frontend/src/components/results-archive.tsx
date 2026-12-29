"use client";

import { PostCard } from "@/components/post-card";
import { getImpactPage, type Page, type PostSummary } from "@/lib/api";
import { useFeed } from "@/lib/use-feed";
import { LoadError } from "@/components/load-error";
import { LoadMore } from "@/components/load-more";
import { PostCardSkeletons } from "@/components/skeleton";

export function ResultsArchive({ initialPage }: { initialPage: Page<PostSummary> | null }) {
  const feed = useFeed(getImpactPage, initialPage);
  const { items: posts, status, refresh } = feed;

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
    <div className="motion-fade">
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {posts.map((post, index) => (
          <PostCard key={post.id} post={post} eager={index === 0} />
        ))}
      </div>
      <LoadMore feed={feed} label="Încarcă mai multe rezultate" />
    </div>
  );
}
