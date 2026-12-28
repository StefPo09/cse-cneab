import { NewsHeader } from "@/components/news-header";
import { ArticleSkeleton } from "@/components/skeleton";

export default function LoadingImpactArticle() {
  return (
    <main className="min-h-screen bg-bg-page text-text-primary">
      <NewsHeader backToHome />
      <ArticleSkeleton label="Se încarcă rezultatul..." />
    </main>
  );
}
