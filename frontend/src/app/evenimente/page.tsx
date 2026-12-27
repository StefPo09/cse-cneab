import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";

import { EventsList } from "@/components/events-list";

export const metadata: Metadata = {
  title: "Evenimente | Consiliul Elevilor CNEAB",
  description:
    "Evenimente și activități organizate de Consiliul Școlar al Elevilor CNEAB.",
  alternates: { canonical: "/evenimente" },
};

export default function EventsPage() {
  return (
    <main className="min-h-screen bg-bg-page text-text-primary">
      <header className="site-header">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-5 py-4 lg:px-8">
          <Link
            href="/"
            className="flex items-center gap-3"
            aria-label="CȘE CNEAB - Acasă"
          >
            <Image
              src="/cse-cneab-logo.png"
              alt="Sigla oficială CȘE CNEAB"
              width={64}
              height={64}
              className="size-16 object-contain"
            />
            <span className="leading-tight">
              <span className="block font-serif text-lg font-bold text-brand-navy sm:text-xl">
                Consiliul Școlar al Elevilor
              </span>
              <span className="mt-1 block text-[11px] text-text-secondary">
                CNEAB · Brașov
              </span>
            </span>
          </Link>
          <nav
            aria-label="Navigare principală"
            className="flex flex-wrap justify-center gap-x-4 gap-y-2 sm:gap-x-6"
          >
            <Link className="site-nav-link" href="/">
              Acasă
            </Link>
            <Link className="site-nav-link" href="/echipa">
              Biroul Executiv
            </Link>
            <Link className="site-nav-link" href="/sondaje">
              Sondaje
            </Link>
            <Link className="site-nav-link" href="/documente">
              Documente
            </Link>
            <Link className="site-nav-link" href="/#trimite-idee">
              Feedback
            </Link>
          </nav>
        </div>
      </header>

      <section className="brand-hero px-5 py-14 text-white md:py-20">
        <div className="mx-auto max-w-7xl">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-brand-gold">
            CȘE CNEAB · Brașov
          </p>
          <h1 className="mt-3 font-serif text-4xl font-bold leading-tight sm:text-5xl md:text-6xl">
            Evenimente și activități
          </h1>
          <p className="mt-5 max-w-2xl text-base leading-7 text-white/85 sm:text-lg">
            Descoperă ce urmează în comunitatea noastră și retrăiește
            activitățile pe care le-am organizat împreună.
          </p>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-5 py-12 md:py-16">
        <EventsList />
      </section>

      <footer className="site-footer bg-brand-navy px-5 py-8 text-white">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 text-sm sm:flex-row sm:items-center sm:justify-between">
          <p className="font-semibold">CȘE CNEAB · Evenimente</p>
          <nav aria-label="Navigare subsol" className="flex gap-5 text-white/75">
            <Link className="transition hover:text-white" href="/">
              Acasă
            </Link>
            <Link className="transition hover:text-white" href="/echipa">
              Biroul Executiv
            </Link>
            <Link className="transition hover:text-white" href="/sondaje">
              Sondaje
            </Link>
            <Link className="transition hover:text-white" href="/documente">
              Documente
            </Link>
            <Link className="transition hover:text-white" href="/#trimite-idee">
              Feedback
            </Link>
          </nav>
        </div>
      </footer>
    </main>
  );
}
