import Link from "next/link";
import { memo } from "react";

import { ContentImage } from "@/components/content-image";
import type { PostSummary } from "@/lib/api";
import { formatDate } from "@/lib/dates";
import { updatedDate } from "@/lib/posts";
import { PostLabels, PostTags } from "@/components/post-labels";

// Memoised: typing in the archive search must not render every card again.
export const PostCard = memo(function PostCard({
  post,
  headingLevel = "h2",
  // The defaults match the three-column archive grids.
  sizes = "(max-width: 639px) 100vw, (max-width: 1023px) 50vw, (max-width: 1279px) 33vw, 400px",
  eager = false,
}: {
  post: PostSummary;
  headingLevel?: "h2" | "h4";
  sizes?: string;
  /** For a card that is visible without scrolling. */
  eager?: boolean;
}) {
  const Heading = headingLevel;
  const href =
    post.post_type === "impact"
      ? `/rezultate/${post.slug}`
      : `/noutati/${post.slug}`;
  const updated = updatedDate(post);
  const contentLabel =
    post.post_type === "impact" ? "rezultatul proiectului" : "articolul";

  return (
    <article
      className={`brand-card brand-card-link overflow-hidden bg-bg-surface ${
        post.category === "important" ? "brand-card-gold" : ""
      }`}
    >
      <Link
        href={href}
        className="group block h-full"
        aria-label={`Citește ${contentLabel}: ${post.title}`}
      >
        {post.cover_image_url && (
          <div className="relative aspect-video bg-brand-navy-soft">
            <ContentImage
              src={post.cover_image_url}
              media={post.cover_image_media}
              alt={post.cover_image_alt}
              fallbackAlt={`Imagine pentru articolul ${post.title}`}
              fill
              sizes={sizes}
              loading={eager ? "eager" : "lazy"}
              className="object-cover"
            />
          </div>
        )}
        <div className="p-5">
          <PostLabels post={post} className="mb-2" />
          <time
            dateTime={post.published_at ?? post.created_at}
            className="text-xs font-medium text-brand-emerald"
          >
            {formatDate(post.published_at ?? post.created_at)}
          </time>
          {updated && (
            <span className="text-xs text-text-secondary">
              {" "}
              · actualizat la <time dateTime={updated}>{formatDate(updated)}</time>
            </span>
          )}
          <Heading className="mt-2 font-serif text-xl font-semibold leading-snug text-brand-navy group-hover:text-brand-emerald">
            {post.title}
          </Heading>
          {post.summary && (
            <p className="mt-2 line-clamp-3 text-sm leading-6 text-text-secondary">
              {post.summary}
            </p>
          )}
          <PostTags post={post} className="mt-3" />
          <span className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-brand-emerald">
            {post.post_type === "impact" ? "Vezi rezultatul" : "Citește articolul"}{" "}
            <span aria-hidden="true">→</span>
          </span>
        </div>
      </Link>
    </article>
  );
});
