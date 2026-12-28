import type { Metadata } from "next";
import Link from "next/link";

import { NewsHeader } from "@/components/news-header";
import { ServerResultsArchive } from "@/components/server/public-content";

export const metadata: Metadata = {
  title: "Ce am făcut | Consiliul Elevilor CNEAB",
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
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-brand-gold">
            Proiecte și inițiative · CȘE CNEAB
          </p>
          <h1 className="mt-3 font-serif text-4xl font-bold leading-tight sm:text-5xl md:text-6xl">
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
    </main>
  );
}
