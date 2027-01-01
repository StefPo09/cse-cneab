import type { Metadata } from "next";
import Link from "next/link";

import { NewsHeader } from "@/components/news-header";
import { ServerResultsArchive } from "@/components/server/public-content";
import { SiteFooter } from "@/components/site-footer";

export const metadata: Metadata = {
  title: "Ce am făcut | Consiliul Școlar al Elevilor CNEAB",
  description:
    "Proiecte, inițiative și rezultate realizate de Consiliul Școlar al Elevilor CNEAB Brașov.",
  alternates: { canonical: "/rezultate" },
};

export default function ResultsPage() {
  return (
    <main className="min-h-screen bg-bg-page text-text-primary">
      <NewsHeader backToHome />
      <section className="brand-hero px-5 py-14 text-white md:py-20">
        <div className="mx-auto max-w-7xl">
          <h1 className="font-serif text-4xl font-bold leading-tight sm:text-5xl md:text-6xl">
            Ce am făcut
          </h1>
          <p className="mt-5 max-w-2xl text-base leading-7 text-white/85 sm:text-lg">
            Rezultate concrete ale ideilor și proiectelor pe care le-am construit
            împreună cu elevii colegiului.
          </p>
        </div>
      </section>
      <section className="mx-auto max-w-7xl px-5 py-12 md:py-16">
        <ServerResultsArchive />
        <div className="mt-10 text-center">
          <Link
            href="/#trimite-idee"
            className="inline-flex items-center gap-2 bg-brand-emerald px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-navy"
          >
            Propune următoarea idee <span aria-hidden="true">→</span>
          </Link>
        </div>
      </section>
      <SiteFooter />
    </main>
  );
}
