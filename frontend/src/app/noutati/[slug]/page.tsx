import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { NewsHeader } from "@/components/news-header";
import { PostArticle } from "@/components/post-article";
import { getPublishedPostBySlug } from "@/lib/server/posts";
import { shareMetadata } from "@/lib/share-metadata";
import { absoluteSiteUrl } from "@/lib/site";

type NewsArticlePageProps = {
  params: Promise<{ slug: string }>;
};

export async function generateMetadata({
  params,
}: NewsArticlePageProps): Promise<Metadata> {
  const { slug } = await params;
  const post = await getPublishedPostBySlug(slug);
  if (!post) {
    return { title: "Articol indisponibil | Consiliul Școlar al Elevilor CNEAB" };
  }

  return shareMetadata({
    title: `${post.title} | Noutăți Consiliul Școlar al Elevilor CNEAB`,
    content: post.excerpt ?? post.content,
    path: `/noutati/${slug}`,
    cover: post.cover_image_url,
    coverAlt: post.cover_image_alt || post.title,
    publishedTime: post.published_at ?? post.created_at,
    modifiedTime: post.content_updated_at,
  });
}

export default async function NewsArticlePage({
  params,
}: NewsArticlePageProps) {
  const { slug } = await params;
  const post = await getPublishedPostBySlug(slug);
  if (!post) {
    notFound();
  }

  return (
    <main className="min-h-screen bg-bg-page text-text-primary">
      <NewsHeader backToHome />
      <PostArticle
        post={post}
        shareUrl={absoluteSiteUrl(`/noutati/${slug}`)}
        backHref="/noutati"
        backLabel="Înapoi la toate noutățile"
        sectionLabel="Noutăți"
        footerLabel="Noutăți"
      />
    </main>
  );
}
