import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";

import { NewsHeader } from "@/components/news-header";
import { getPublishedPostBySlug } from "@/lib/server/posts";

type NewsArticlePageProps = {
  params: Promise<{ slug: string }>;
};

function articleDescription(content: string, excerpt: string | null): string {
  return (excerpt ?? content).replace(/\s+/g, " ").trim().slice(0, 180);
}

function publicationDate(value: string): string {
  return new Intl.DateTimeFormat("ro-RO", {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(value));
}

export async function generateMetadata({
  params,
}: NewsArticlePageProps): Promise<Metadata> {
  const { slug } = await params;
  const post = await getPublishedPostBySlug(slug);
  if (!post) {
    return { title: "Articol indisponibil | CȘE CNEAB" };
  }

  const description = articleDescription(post.content, post.excerpt);
  const title = `${post.title} | Noutăți CȘE CNEAB`;
  return {
    title,
    description,
    openGraph: {
      type: "article",
      title,
      description,
      publishedTime: post.published_at ?? post.created_at,
      ...(post.cover_image_url ? { images: [post.cover_image_url] } : {}),
    },
  };
}

export default async function NewsArticlePage({
  params,
}: NewsArticlePageProps) {
  const { slug } = await params;
  const post = await getPublishedPostBySlug(slug);
  if (!post) {
    notFound();
  }

  const publishedAt = post.published_at ?? post.created_at;
  return (
    <main className="min-h-screen bg-bg-page text-text-primary">
      <NewsHeader backToHome />
      <article className="mx-auto max-w-4xl px-5 py-10 md:py-16">
        <Link
          href="/noutati"
          className="text-sm font-semibold text-brand-emerald transition hover:text-brand-navy"
        >
          ← Toate noutățile
        </Link>
        <header className="mt-8 border-b border-border-subtle pb-7">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-brand-emerald">
            Noutăți · CȘE CNEAB
          </p>
          <h1 className="mt-3 font-serif text-3xl font-bold leading-tight text-brand-navy sm:text-4xl md:text-5xl">
            {post.title}
          </h1>
          <time
            dateTime={publishedAt}
            className="mt-5 block text-sm text-text-secondary"
          >
            Publicat la {publicationDate(publishedAt)}
          </time>
          {post.excerpt && (
            <p className="mt-5 max-w-3xl text-lg leading-8 text-text-secondary">
              {post.excerpt}
            </p>
          )}
        </header>
        {post.cover_image_url && (
          <div className="relative mt-8 aspect-video overflow-hidden bg-brand-navy-soft">
            <Image
              src={post.cover_image_url}
              alt={`Imagine pentru articolul ${post.title}`}
              fill
              sizes="(max-width: 896px) 100vw, 896px"
              unoptimized
              priority
              className="object-cover"
            />
          </div>
        )}
        <div className="mt-8 whitespace-pre-line text-[15px] leading-8 text-text-primary">
          {post.content}
        </div>
        <Link
          href="/noutati"
          className="mt-10 inline-flex items-center gap-2 border border-brand-navy px-5 py-3 text-sm font-semibold text-brand-navy transition hover:bg-brand-navy hover:text-white"
        >
          ← Înapoi la toate noutățile
        </Link>
      </article>
      <footer className="site-footer bg-brand-navy px-5 py-8 text-white">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 text-sm sm:flex-row sm:items-center sm:justify-between">
          <p className="font-semibold">CȘE CNEAB · Noutăți</p>
          <Link className="text-white/75 transition hover:text-white" href="/">
            Pagina principală
          </Link>
        </div>
      </footer>
    </main>
  );
}
