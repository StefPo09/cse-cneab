import Link from "next/link";

import { ContentImage } from "@/components/content-image";
import type { Post } from "@/lib/api";

function publicationDate(post: Post): string {
  return new Intl.DateTimeFormat("ro-RO", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(post.published_at ?? post.created_at));
}

export function PostCard({
  post,
  headingLevel = "h2",
}: {
  post: Post;
  headingLevel?: "h2" | "h4";
}) {
  const Heading = headingLevel;
  const summary = post.excerpt ?? post.content.slice(0, 180);
  const href =
    post.post_type === "impact"
      ? `/rezultate/${post.slug}`
      : `/noutati/${post.slug}`;
  const contentLabel =
    post.post_type === "impact" ? "rezultatul proiectului" : "articolul";

  return (
    <article className="brand-card brand-card-link overflow-hidden bg-bg-surface">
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
              sizes="(max-width: 768px) 100vw, 50vw"
              className="object-cover"
            />
          </div>
        )}
        <div className="p-5">
          <time
            dateTime={post.published_at ?? post.created_at}
            className="text-xs font-medium text-brand-emerald"
          >
            {publicationDate(post)}
          </time>
          <Heading className="mt-2 font-serif text-xl font-semibold leading-snug text-brand-navy group-hover:text-brand-emerald">
            {post.title}
          </Heading>
          {summary && (
            <p className="mt-2 line-clamp-3 text-sm leading-6 text-text-secondary">
              {summary}
            </p>
          )}
          <span className="mt-4 inline-flex items-center gap-2 text-sm font-semibold text-brand-emerald">
            {post.post_type === "impact" ? "Vezi rezultatul" : "Citește articolul"}{" "}
            <span aria-hidden="true">→</span>
          </span>
        </div>
      </Link>
    </article>
  );
}
