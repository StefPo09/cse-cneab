import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { NewsHeader } from "@/components/news-header";
import { PostArticle } from "@/components/post-article";
import { getPublishedPostBySlug } from "@/lib/server/posts";
import { shareMetadata } from "@/lib/share-metadata";
import { absoluteSiteUrl } from "@/lib/site";

type ImpactArticlePageProps = {
  params: Promise<{ slug: string }>;
};

export async function generateMetadata({
  params,
}: ImpactArticlePageProps): Promise<Metadata> {
  const { slug } = await params;
  const post = await getPublishedPostBySlug(slug, "impact");
  if (!post) {
    return { title: "Rezultat indisponibil | Consiliul Școlar al Elevilor CNEAB" };
  }

  return shareMetadata({
    title: `${post.title} | Rezultate Consiliul Școlar al Elevilor CNEAB`,
    content: post.excerpt ?? post.content,
    path: `/rezultate/${slug}`,
    cover: post.cover_image_url,
    coverAlt: post.cover_image_alt || post.title,
    publishedTime: post.published_at ?? post.created_at,
    modifiedTime: post.content_updated_at,
  });
}

export default async function ImpactArticlePage({
  params,
}: ImpactArticlePageProps) {
  const { slug } = await params;
  const post = await getPublishedPostBySlug(slug, "impact");
  if (!post) {
    notFound();
  }

  return (
    <main className="min-h-screen bg-bg-page text-text-primary">
      <NewsHeader backToHome />
      <PostArticle
        post={post}
        shareUrl={absoluteSiteUrl(`/rezultate/${slug}`)}
        backHref="/rezultate"
        backLabel="Înapoi la rezultate"
        sectionLabel="Rezultate"
        footerLabel="Rezultate"
      />
    </main>
  );
}
