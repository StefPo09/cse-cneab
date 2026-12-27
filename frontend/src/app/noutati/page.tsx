import type { Metadata } from "next";
import Link from "next/link";

import { NewsArchive } from "@/components/news-archive";
import { NewsHeader } from "@/components/news-header";

export const metadata: Metadata = {
  title: "Noutăți și anunțuri | Consiliul Elevilor CNEAB",
  description:
    "Articole și anunțuri publicate de Consiliul Școlar al Elevilor CNEAB Brașov.",
  alternates: { canonical: "/noutati" },
};

export default function NewsPage() {
  return (
    <main className="min-h-screen bg-bg-page text-text-primary">
      <NewsHeader />
      <section className="brand-hero px-5 py-14 text-white md:py-20">
        <div className="mx-auto max-w-7xl">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-brand-gold">
            CȘE CNEAB · Brașov
          </p>
          <h1 className="mt-3 font-serif text-4xl font-bold leading-tight sm:text-5xl md:text-6xl">
            Noutăți și anunțuri
          </h1>
          <p className="mt-5 max-w-2xl text-base leading-7 text-white/85 sm:text-lg">
            Articole, proiecte și informații importante pentru comunitatea
            colegiului.
          </p>
        </div>
      </section>
      <section className="mx-auto max-w-7xl px-5 py-12 md:py-16">
        <NewsArchive />
        <div className="mt-10 text-center">
          <Link
            href="/"
            className="inline-flex items-center gap-2 border border-brand-navy px-5 py-3 text-sm font-semibold text-brand-navy transition hover:bg-brand-navy hover:text-white"
          >
            ← Înapoi la pagina principală
          </Link>
        </div>
      </section>
      <footer className="site-footer bg-brand-navy px-5 py-8 text-white">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 text-sm sm:flex-row sm:items-center sm:justify-between">
          <p className="font-semibold">CȘE CNEAB · Noutăți</p>
          <nav aria-label="Navigare subsol" className="flex gap-5 text-white/75">
            <Link className="transition hover:text-white" href="/">
              Acasă
            </Link>
            <Link className="transition hover:text-white" href="/evenimente">
              Evenimente
            </Link>
          </nav>
        </div>
      </footer>
    </main>
  );
}
