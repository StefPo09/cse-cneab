import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { NewsHeader } from "@/components/news-header";
import { PostArticle } from "@/components/post-article";
import { getPublishedPostBySlug } from "@/lib/server/posts";

type NewsArticlePageProps = {
  params: Promise<{ slug: string }>;
};

function articleDescription(content: string, excerpt: string | null): string {
  return (excerpt ?? content).replace(/\s+/g, " ").trim().slice(0, 180);
}

export async function generateMetadata({
  params,
}: NewsArticlePageProps): Promise<Metadata> {
  const { slug } = await params;
  const post = await getPublishedPostBySlug(slug);
  if (!post) {
    return { title: "Articol indisponibil | Consiliul Elevilor CNEAB" };
  }

  const description = articleDescription(post.content, post.excerpt);
  const title = `${post.title} | Noutăți Consiliul Elevilor CNEAB`;
  return {
    title,
    description,
    alternates: { canonical: `/noutati/${slug}` },
    openGraph: {
      type: "article",
      title,
      description,
      publishedTime: post.published_at ?? post.created_at,
      ...(post.cover_image_url
        ? {
            images: [
              { url: post.cover_image_url, alt: post.cover_image_alt || post.title },
            ],
          }
        : {}),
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

  return (
    <main className="min-h-screen bg-bg-page text-text-primary">
      <NewsHeader backToHome />
      <PostArticle
        post={post}
        backHref="/noutati"
        backLabel="Înapoi la toate noutățile"
        sectionLabel="Noutăți"
        footerLabel="Noutăți"
      />
    </main>
  );
}
