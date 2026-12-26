import { NewsHeader } from "@/components/news-header";

export default function LoadingImpactArticle() {
  return (
    <main className="min-h-screen bg-bg-page text-text-primary">
      <NewsHeader backToHome />
      <div
        role="status"
        className="mx-auto max-w-4xl px-5 py-16 text-center text-text-secondary"
      >
        Se încarcă rezultatul...
      </div>
    </main>
  );
}
