import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";

import { NewsHeader } from "@/components/news-header";
import { SiteSearch } from "@/components/search-results";

export const metadata: Metadata = {
  title: "Căutare | Consiliul Școlar al Elevilor CNEAB",
  description: "Caută în noutățile, evenimentele și documentele publice ale CȘE CNEAB.",
  alternates: { canonical: "/cautare" },
  robots: { index: false, follow: true },
};

export default function SearchPage() {
  return (
    <main className="min-h-screen bg-bg-page text-text-primary">
      <NewsHeader />
      <section className="brand-hero px-5 py-10 text-white md:py-14">
        <div className="mx-auto max-w-4xl">
          <h1 className="font-serif text-4xl font-bold leading-tight sm:text-5xl">Căutare</h1>
          <p className="mt-4 max-w-2xl text-base leading-7 text-white/85">
            Noutăți, rezultate, evenimente, documente și membrii Biroului executiv.
          </p>
        </div>
      </section>
      <section className="mx-auto max-w-4xl px-5 py-12">
        {/* The query is in the URL, which is only known in the browser. */}
        <Suspense fallback={<p role="status">Se încarcă căutarea...</p>}>
          <SiteSearch />
        </Suspense>
      </section>
      <footer className="site-footer bg-brand-navy px-5 py-8 text-white">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 text-sm sm:flex-row sm:items-center sm:justify-between">
          <p className="font-semibold">CȘE CNEAB · Căutare</p>
          <Link className="text-white/75 transition hover:text-white" href="/">
            Înapoi la pagina principală
          </Link>
        </div>
      </footer>
    </main>
  );
}
