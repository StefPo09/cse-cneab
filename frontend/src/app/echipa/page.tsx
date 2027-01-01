import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";

import { ServerTeamGrid, ServerTeamPresentation } from "@/components/server/public-content";
import { SearchLink } from "@/components/search-link";

export const metadata: Metadata = {
  title: "Biroul executiv (BEx) | Consiliul Școlar al Elevilor CNEAB",
  description:
    "Cunoaște Biroul executiv al Consiliului Școlar al Elevilor de la Colegiul Național Economic „Andrei Bârseanu” Brașov.",
  alternates: { canonical: "/echipa" },
};

export default function TeamPage() {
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
            <Link className="site-nav-link" href="/#noutati">
              Noutăți
            </Link>
            <Link className="site-nav-link" href="/evenimente">
              Evenimente
            </Link>
            <Link className="site-nav-link" href="/implica-te">
              Implică-te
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
            <SearchLink />
          </nav>
        </div>
      </header>

      {/* The photo is behind the text and the logo. The padding below them, and the
          photo's position, keep every head under both at any width. */}
      <section className="brand-hero relative isolate overflow-hidden pt-12 pb-[calc(33vw+1rem)] text-white">
        <div className="absolute inset-x-0 -bottom-[14vw] -z-10">
          <Image
            src="/bex-group.jpg"
            alt="Fotografie de grup cu membrii Biroului executiv"
            width={2048}
            height={1538}
            loading="eager"
            fetchPriority="high"
            sizes="100vw"
            className="aspect-[2048/1538] h-auto w-full object-cover"
          />
          <div aria-hidden="true" className="absolute inset-0 bg-linear-to-b from-brand-navy/75 via-brand-navy/55 to-brand-navy/15" />
          <div aria-hidden="true" className="absolute inset-x-0 top-0 h-1/4 bg-linear-to-b from-brand-navy to-transparent" />
        </div>
        <div className="mx-auto grid max-w-7xl items-center gap-8 px-5 md:grid-cols-[1fr_280px] md:gap-16">
          <div>
            <h1 className="font-serif text-4xl font-bold leading-tight sm:text-5xl md:text-6xl">
              Biroul executiv
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-7 text-white sm:text-lg">
              Elevii care coordonează activitatea Consiliului Școlar al
              Elevilor și reprezintă vocea comunității noastre.
            </p>
            <p className="mt-5 text-sm text-white/85">
              Colegiul Național Economic „Andrei Bârseanu” · Brașov
            </p>
          </div>
          <Image
            src="/bex-logo-white.png"
            alt="Sigla Biroului executiv al CȘE CNEAB"
            width={699}
            height={668}
            loading="eager"
            sizes="(max-width: 768px) 200px, 260px"
            className="mx-auto h-auto w-full max-w-[200px] md:max-w-[260px]"
          />
        </div>
      </section>

      <section className="px-5 py-12 md:py-16">
        <div className="mx-auto max-w-7xl">
          <ServerTeamPresentation />
        </div>
      </section>

      <section className="bg-bg-surface px-5 py-12 md:py-16">
        <div className="mx-auto max-w-7xl">
          <div className="mb-8 flex flex-col justify-between gap-3 border-b border-border-subtle pb-5 sm:flex-row sm:items-end">
            <div>
              <h2 className="mt-2 font-serif text-3xl font-bold text-brand-navy sm:text-4xl">
                Membrii Biroului executiv
              </h2>
            </div>
          </div>
          <ServerTeamGrid />
        </div>
      </section>

      <section className="px-5 py-12 md:py-16">
        <div className="mx-auto flex max-w-7xl flex-col justify-between gap-6 border-l-4 border-brand-gold bg-bg-surface p-6 shadow-[0_2px_10px_rgba(15,39,68,0.05)] sm:flex-row sm:items-center sm:p-8">
          <div>
            <h2 className="font-serif text-2xl font-bold text-brand-navy">
              Ai o idee sau o întrebare pentru BEx?
            </h2>
            <p className="mt-2 text-sm leading-6 text-text-secondary">
              Trimite-ne un mesaj — vrem să auzim vocea elevilor.
            </p>
          </div>
          <Link
            href="/#trimite-idee"
            className="inline-flex w-fit shrink-0 items-center gap-2 bg-brand-emerald px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-navy"
          >
            Scrie-ne <span aria-hidden="true">↗</span>
          </Link>
        </div>
      </section>

      <footer className="site-footer bg-brand-navy px-5 py-8 text-white">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 text-sm sm:flex-row sm:items-center sm:justify-between">
          <p className="font-semibold">CȘE CNEAB · Biroul executiv</p>
          <Link className="text-white/75 transition hover:text-white" href="/">
            Înapoi la pagina principală
          </Link>
        </div>
      </footer>
    </main>
  );
}
