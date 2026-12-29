import Link from "next/link";

import { ContentImage } from "@/components/content-image";
import { ShareActions } from "@/components/share-actions";
import type { Post } from "@/lib/api";
import { formatDate } from "@/lib/dates";
import { updatedDate } from "@/lib/posts";
import { PostLabels, PostTags } from "@/components/post-labels";

export function PostArticle({
  post,
  backHref,
  backLabel,
  sectionLabel,
  footerLabel,
  shareUrl = "",
  preview = false,
}: {
  post: Post;
  backHref: string;
  backLabel: string;
  sectionLabel: string;
  footerLabel: string;
  /** Needed everywhere but in the preview, which has no share buttons. */
  shareUrl?: string;
  /** Inside the admin editor: only the article, without navigation. */
  preview?: boolean;
}) {
  const publishedAt = post.published_at ?? post.created_at;
  const updated = updatedDate(post);

  return (
    <>
      <article className="mx-auto max-w-4xl px-5 py-10 md:py-16">
        {!preview && (
          <Link
            href={backHref}
            className="text-sm font-semibold text-brand-emerald transition hover:text-brand-navy"
          >
            ← {backLabel}
          </Link>
        )}
        <header className="mt-8 border-b border-border-subtle pb-7">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-brand-emerald">
            {sectionLabel} · CȘE CNEAB
          </p>
          <h1 className="mt-3 font-serif text-3xl font-bold leading-tight text-brand-navy sm:text-4xl md:text-5xl">
            {post.title}
          </h1>
          <PostLabels post={post} className="mt-4" />
          <p className="mt-5 text-sm text-text-secondary">
            <time dateTime={publishedAt}>Publicat la {formatDate(publishedAt)}</time>
            {updated && (
              <>
                {" "}
                · <time dateTime={updated}>Actualizat la {formatDate(updated)}</time>
              </>
            )}
          </p>
          <PostTags post={post} className="mt-3" />
          {post.excerpt && (
            <p className="mt-5 max-w-3xl text-lg leading-8 text-text-secondary">
              {post.excerpt}
            </p>
          )}
        </header>
        {post.cover_image_url && (
          <div className="relative mt-8 aspect-video overflow-hidden bg-brand-navy-soft">
            <ContentImage
              src={post.cover_image_url}
              media={post.cover_image_media}
              alt={post.cover_image_alt}
              fallbackAlt={`Imagine pentru ${sectionLabel.toLocaleLowerCase("ro-RO")}: ${post.title}`}
              fill
              sizes="(max-width: 896px) 100vw, 896px"
              loading="eager"
              fetchPriority="high"
              className="object-cover"
            />
          </div>
        )}
        <div className="mt-8 whitespace-pre-line text-[15px] leading-8 text-text-primary">
          {post.content}
        </div>
        {!preview && (
          <>
            <ShareActions title={post.title} url={shareUrl} />
            <Link
              href={backHref}
              className="mt-10 inline-flex items-center gap-2 border border-brand-navy px-5 py-3 text-sm font-semibold text-brand-navy transition hover:bg-brand-navy hover:text-white"
            >
              ← {backLabel}
            </Link>
          </>
        )}
      </article>
      {!preview && (
        <footer className="site-footer bg-brand-navy px-5 py-8 text-white">
          <div className="mx-auto flex max-w-7xl flex-col gap-3 text-sm sm:flex-row sm:items-center sm:justify-between">
            <p className="font-semibold">CȘE CNEAB · {footerLabel}</p>
            <Link className="text-white/75 transition hover:text-white" href="/">
              Pagina principală
            </Link>
          </div>
        </footer>
      )}
    </>
  );
}
