import { ArticleSkeleton } from "@/components/skeleton";

export default function LoadingEvent() {
  return (
    <main className="min-h-screen bg-bg-page text-text-primary">
      {/* Holds the place of the page header. */}
      <div className="site-header h-[90px]" />
      <ArticleSkeleton label="Se încarcă evenimentul..." />
    </main>
  );
}
