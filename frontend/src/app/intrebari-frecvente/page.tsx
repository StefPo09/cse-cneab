import type { Metadata } from "next";
import Link from "next/link";

import { NewsHeader } from "@/components/news-header";
import { ServerFaq } from "@/components/server/public-content";
import { SiteFooter } from "@/components/site-footer";

export const metadata: Metadata = {
  title: "Întrebări frecvente | Consiliul Școlar al Elevilor CNEAB",
  description:
    "Răspunsuri la întrebările elevilor despre Consiliul Școlar al Elevilor CNEAB.",
  alternates: { canonical: "/intrebari-frecvente" },
};

export default function FaqPage() {
  return (
    <main className="min-h-screen bg-bg-page text-text-primary">
      <NewsHeader />

      <section className="brand-hero px-5 py-14 text-white md:py-20">
        <div className="mx-auto max-w-4xl">
          <h1 className="font-serif text-4xl font-bold leading-tight sm:text-5xl">
            Întrebări frecvente
          </h1>
          <p className="mt-5 max-w-2xl text-base leading-7 text-white/85 sm:text-lg">
            Răspunsuri scurte despre Consiliul Școlar al Elevilor și despre cum
            te poți implica.
          </p>
        </div>
      </section>

      <div className="mx-auto max-w-4xl px-5 py-12 md:py-16">
        <ServerFaq />

        <section
          aria-labelledby="faq-contact"
          className="brand-card brand-card-gold mt-12 bg-bg-surface p-6"
        >
          <h2 id="faq-contact" className="font-serif text-2xl font-bold text-brand-navy">
            Nu ai găsit răspunsul?
          </h2>
          <p className="mt-2 text-sm leading-6 text-text-secondary">
            Scrie-ne o întrebare sau o idee. Pentru o problemă care trebuie
            analizată, trimite o sesizare.
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <Link
              href="/#trimite-idee"
              className="pressable bg-brand-emerald px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-navy"
            >
              Scrie-ne
            </Link>
            <Link
              href="/#trimite-sesizare"
              className="pressable border border-alert-red px-5 py-3 text-sm font-semibold text-alert-red transition hover:bg-alert-red hover:text-white"
            >
              Trimite o sesizare
            </Link>
          </div>
        </section>
      </div>
      <SiteFooter />
    </main>
  );
}
