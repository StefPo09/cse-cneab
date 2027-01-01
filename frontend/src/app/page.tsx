import { CommunityFeed } from "@/components/community-feed";
import { FeedbackForm } from "@/components/feedback-form";
import { ComplaintForm } from "@/components/complaint-form";
import {
  ServerHomeFaq,
  ServerLatestNews,
  ServerTeamGrid,
  ServerUpcomingActivities,
} from "@/components/server/public-content";
import Image from "next/image";
import Link from "next/link";
import { SearchLink } from "@/components/search-link";

const pillars = [
  {
    icon: "◉",
    title: "Reprezentare",
    description:
      "Dăm mai departe vocea elevilor și susținem un dialog deschis în comunitatea școlii.",
  },
  {
    icon: "✦",
    title: "Inițiativă",
    description:
      "Încurajăm ideile care pot deveni proiecte, activități și experiențe pentru elevi.",
  },
  {
    icon: "⇄",
    title: "Implicare",
    description:
      "Construim punți între elevi, profesori și conducerea Colegiului.",
  },
];

const principles = [
  {
    title: "Deviză",
    text: "Ascultăm. Reprezentăm. Construim împreună.",
  },
  {
    title: "Valori",
    text: "Respect, responsabilitate, colaborare și inițiativă.",
  },
  {
    title: "Misiune",
    text: "Să reprezentăm interesele elevilor și să încurajăm participarea lor la viața școlii.",
  },
  {
    title: "Viziune",
    text: "O comunitate în care fiecare elev se simte ascultat și poate contribui.",
  },
];

export default function Home() {
  return (
    <main id="top" className="overflow-clip bg-bg-page text-text-primary">
      <header className="site-header">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-5 lg:px-8 xl:flex-nowrap xl:gap-2">
          <a
            href="#top"
            className="flex shrink-0 items-center gap-2"
            aria-label="CȘE CNEAB - Acasă"
          >
            <Image
              src="/cse-cneab-logo.png"
              alt="Sigla oficială CȘE CNEAB"
              width={56}
              height={56}
              loading="eager"
              className="size-12 object-contain"
            />
            <span className="leading-tight">
              <span className="block font-serif text-base font-bold text-brand-navy">
                <span className="sm:hidden">CȘE CNEAB</span>
                <span className="hidden sm:inline">
                  Consiliul Școlar al Elevilor
                </span>
              </span>
              <span className="mt-1 block text-[11px] text-text-secondary">
                CNEAB · Brașov
              </span>
            </span>
          </a>

          <nav
            aria-label="Navigare principală"
            className="order-2 hidden flex-wrap items-center justify-center gap-x-3 gap-y-1 text-sm md:flex xl:order-none xl:flex-1 xl:justify-end xl:gap-x-3"
          >
            <Link className="site-nav-link" href="/implica-te">
              Implică-te
            </Link>
            <a className="site-nav-link" href="#noutati">
              Noutăți
            </a>
            <Link className="site-nav-link" href="/evenimente">
              Evenimente
            </Link>
            <Link className="site-nav-link" href="/rezultate">
              Rezultate
            </Link>
            <Link className="site-nav-link" href="/echipa">
              Echipa
            </Link>
            <details className="motion-disclosure relative z-50">
              <summary className="site-nav-link flex min-h-11 cursor-pointer list-none items-center gap-1 rounded-sm px-2 py-2 xl:px-0">
                Mai multe
                <span aria-hidden="true" className="text-xs">
                  ⌄
                </span>
              </summary>
              <div className="absolute right-0 top-full z-50 grid min-w-44 rounded-sm border border-border-subtle bg-bg-surface p-2 shadow-lg">
                <a className="site-nav-link rounded-sm px-3 py-2" href="#despre">
                  Despre CȘE
                </a>
                <Link
                  className="site-nav-link rounded-sm px-3 py-2"
                  href="/sondaje"
                >
                  Sondaje
                </Link>
                <Link
                  className="site-nav-link rounded-sm px-3 py-2"
                  href="/documente"
                >
                  Documente
                </Link>
                <Link
                  className="site-nav-link rounded-sm px-3 py-2"
                  href="/intrebari-frecvente"
                >
                  Întrebări frecvente
                </Link>
                <Link
                  className="site-nav-link rounded-sm px-3 py-2"
                  href="/admin/login"
                  prefetch={false}
                >
                  Autentificare
                </Link>
                <Link
                  className="site-nav-link rounded-sm px-3 py-2"
                  href="/contact"
                >
                  Contact
                </Link>
              </div>
            </details>
          </nav>

          <div className="order-3 flex w-full gap-2 md:w-auto xl:order-none xl:shrink-0">
            <a
              href="#trimite-idee"
              className="pressable flex min-h-11 flex-1 items-center justify-center rounded-sm bg-brand-emerald px-3 py-2.5 text-center text-xs font-semibold text-white transition hover:bg-brand-navy md:flex-none xl:text-sm"
            >
              Trimite o idee <span aria-hidden="true">&nbsp;↗</span>
            </a>
            <a
              href="#trimite-sesizare"
              aria-label="Trimite o sesizare"
              className="pressable flex min-h-11 flex-1 items-center justify-center rounded-sm border border-alert-red px-3 py-2.5 text-center text-xs font-semibold text-alert-red transition hover:bg-alert-red hover:text-white md:flex-none xl:px-3 xl:text-sm"
            >
              <span className="md:hidden xl:inline">Trimite o sesizare</span>
              <span className="hidden md:inline xl:hidden">Sesizare</span>
              <span aria-hidden="true">&nbsp;↗</span>
            </a>
          </div>

          <SearchLink className="order-1 ml-auto xl:order-none xl:ml-0" />

          <details className="motion-disclosure order-4 w-full border-t border-brand-gold/30 pt-3 md:hidden">
            <summary className="flex min-h-11 cursor-pointer items-center justify-between rounded-sm px-2 font-semibold text-brand-navy focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-emerald">
              Meniu
              <span aria-hidden="true">⌄</span>
            </summary>
            <nav
              aria-label="Navigare mobilă"
              className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3"
            >
              <a className="site-nav-link flex min-h-11 items-center rounded-sm px-3 py-2" href="#despre">
                Despre CȘE
              </a>
              <Link className="site-nav-link flex min-h-11 items-center rounded-sm px-3 py-2" href="/implica-te">
                Implică-te
              </Link>
              <a className="site-nav-link flex min-h-11 items-center rounded-sm px-3 py-2" href="#noutati">
                Noutăți
              </a>
              <Link className="site-nav-link flex min-h-11 items-center rounded-sm px-3 py-2" href="/evenimente">
                Evenimente
              </Link>
              <Link className="site-nav-link flex min-h-11 items-center rounded-sm px-3 py-2" href="/rezultate">
                Rezultate
              </Link>
              <Link className="site-nav-link flex min-h-11 items-center rounded-sm px-3 py-2" href="/echipa">
                Echipa
              </Link>
              <Link className="site-nav-link flex min-h-11 items-center rounded-sm px-3 py-2" href="/sondaje">
                Sondaje
              </Link>
              <Link className="site-nav-link flex min-h-11 items-center rounded-sm px-3 py-2" href="/documente">
                Documente
              </Link>
              <Link className="site-nav-link flex min-h-11 items-center rounded-sm px-3 py-2" href="/intrebari-frecvente">
                Întrebări frecvente
              </Link>
              <Link className="site-nav-link flex min-h-11 items-center rounded-sm px-3 py-2" href="/admin/login" prefetch={false}>
                Autentificare
              </Link>
              <Link className="site-nav-link flex min-h-11 items-center rounded-sm px-3 py-2" href="/contact">
                Contact
              </Link>
            </nav>
          </details>
        </div>
      </header>

      <section
        className="brand-photo-hero relative flex min-h-[440px] items-center justify-center bg-brand-navy bg-cover bg-center px-6 py-20 text-center text-white sm:min-h-[520px]"
        aria-labelledby="hero-heading"
      >
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
          <Image
            src="https://cneab.ro/wp/wp-content/uploads/2023/09/sediul-principal-1.jpeg"
            alt=""
            fill
            sizes="100vw"
            preload
            fetchPriority="high"
            className="object-cover object-center"
          />
          <div
            className="absolute inset-0"
            style={{
              background: "rgb(2 3 122 / 80%)",
            }}
          />
        </div>
        <div className="hero-entrance relative z-10 mx-auto max-w-4xl">
          <p className="mb-5 text-sm font-semibold uppercase tracking-[0.2em] text-brand-gold">
            Colegiul Național Economic „Andrei Bârseanu” · Brașov
          </p>
          <h1
            id="hero-heading"
            className="font-serif text-4xl font-bold leading-tight sm:text-5xl md:text-6xl"
          >
            Consiliul Școlar al Elevilor
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-base leading-7 text-white/90 sm:text-lg">
            Reprezentăm vocea elevilor. Ascultăm ideile. Ne implicăm în
            comunitatea CNEAB.
          </p>
          <div className="mt-8 flex flex-wrap justify-center gap-3">
            <a
              href="#despre"
              className="pressable rounded-sm bg-brand-emerald px-6 py-3 text-sm font-bold text-white transition hover:bg-white hover:text-brand-navy"
            >
              Despre consiliu <span aria-hidden="true">→</span>
            </a>
            <Link
              href="/implica-te"
              className="pressable rounded-sm border border-white/70 px-6 py-3 text-sm font-bold text-white transition hover:bg-white hover:text-brand-navy"
            >
              Cum te poți implica
            </Link>
          </div>
        </div>
      </section>

      <section id="despre" className="scroll-mt-6 bg-bg-page px-5 py-16 md:py-20">
        <div className="scroll-reveal mx-auto max-w-7xl">
          <SectionHeading title="Vocea elevilor, în centrul comunității" />
          <p className="mx-auto mt-5 max-w-3xl text-center text-[15px] leading-8 text-text-secondary">
            Consiliul Școlar al Elevilor de la CNEAB este format din elevi care
            își asumă să reprezinte colegii, să aducă ideile lor în discuție și
            să contribuie la o viață școlară mai activă și mai apropiată de
            nevoile comunității.
          </p>

          <div className="mt-12 grid gap-6 md:grid-cols-3">
            {pillars.map((pillar) => (
              <article
                key={pillar.title}
                className={`brand-card ${pillar.title === "Inițiativă" ? "brand-card-gold" : ""} bg-bg-surface px-7 py-8 text-center`}
              >
                <span
                  aria-hidden="true"
                  className={`mx-auto flex size-[68px] items-center justify-center rounded-full border text-3xl ${
                    pillar.title === "Inițiativă"
                      ? "border-brand-gold/25 bg-brand-gold-soft text-brand-navy"
                      : "border-brand-emerald/20 bg-brand-emerald-soft text-brand-emerald"
                  }`}
                >
                  {pillar.icon}
                </span>
                <h2 className="mt-5 font-serif text-2xl font-semibold text-brand-navy">
                  {pillar.title}
                </h2>
                <p className="mt-3 text-[15px] leading-7 text-text-secondary">
                  {pillar.description}
                </p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section id="noutati" className="scroll-mt-6 bg-bg-surface">
        <CommunityFeed
          news={<ServerLatestNews />}
          activities={<ServerUpcomingActivities />}
        />
      </section>

      <section className="bg-brand-emerald-soft px-5 py-10">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-5 text-center sm:flex-row sm:text-left">
          <div>
            <h2 className="mt-2 font-serif text-2xl font-bold text-brand-navy">
              Vezi ce am construit împreună.
            </h2>
          </div>
          <Link
            href="/rezultate"
            className="inline-flex items-center gap-2 bg-brand-navy px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-emerald"
          >
            Proiecte și rezultate <span aria-hidden="true">→</span>
          </Link>
        </div>
      </section>

      <section className="relative bg-brand-navy px-5 py-16 text-white md:py-20">
        <div className="scroll-reveal relative mx-auto max-w-7xl">
          <SectionHeading
            title="Viziune · Misiune · Valori · Deviză"
            light
          />
          <div className="mt-10 grid gap-0 sm:grid-cols-2 lg:grid-cols-4">
            {principles.map((principle) => (
              <article
                key={principle.title}
                className="border-t border-white/20 px-5 py-6 text-center first:border-t-0 sm:border-t-0 sm:border-l sm:first:border-l-0"
              >
                <h3 className="font-serif text-2xl font-semibold text-brand-gold">
                  {principle.title}
                </h3>
                <p className="mx-auto mt-3 max-w-xs text-sm leading-7 text-white/85">
                  {principle.text}
                </p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section
        id="echipa"
        className="scroll-mt-6 bg-bg-page px-5 py-16 md:py-20"
      >
        <div className="scroll-reveal mx-auto max-w-7xl">
          <SectionHeading
            title="Biroul executiv (BEx)"
          />
          <p className="mx-auto mt-5 max-w-2xl text-center text-[15px] leading-7 text-text-secondary">
            Cunoaște elevii care reprezintă comunitatea școlară și lucrează
            pentru a transforma ideile în inițiative.
          </p>
          <div className="mt-10">
            <ServerTeamGrid />
          </div>
          <div className="mt-8 text-center">
            <Link
              href="/echipa"
              className="inline-flex items-center gap-2 border border-brand-navy px-5 py-3 text-sm font-semibold text-brand-navy transition hover:bg-brand-navy hover:text-white"
            >
              Vezi pagina Biroului executiv <span aria-hidden="true">→</span>
            </Link>
          </div>
        </div>
      </section>

      <section
        aria-labelledby="faq-heading"
        className="bg-brand-gold-soft px-5 py-16 md:py-20"
      >
        <div className="mx-auto max-w-4xl">
          <h2
            id="faq-heading"
            className="mb-8 text-center font-serif text-3xl font-bold leading-tight text-brand-navy sm:text-4xl"
          >
            Întrebări frecvente
          </h2>
          <ServerHomeFaq />
          <div className="mt-8 text-center">
            <Link
              href="/intrebari-frecvente"
              className="inline-flex items-center gap-2 bg-brand-navy px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-emerald"
            >
              Vezi toate întrebările <span aria-hidden="true">→</span>
            </Link>
          </div>
        </div>
      </section>

      <section
        id="trimite-idee"
        className="scroll-mt-6 bg-bg-surface px-5 py-16 md:py-20"
      >
        <div className="mx-auto grid max-w-7xl items-start gap-10 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16">
          <div className="pt-2">
            <h2 className="mt-3 font-serif text-3xl font-bold leading-tight text-brand-navy sm:text-4xl">
              Schimbarea începe cu o idee.
            </h2>
            <p className="mt-4 max-w-md text-[15px] leading-7 text-text-secondary">
              Ai o propunere, o întrebare sau o sugestie pentru comunitatea
              școlii? Scrie-ne. Fiecare mesaj este un punct bun de pornire.
            </p>
          </div>
          <FeedbackForm />
        </div>
      </section>

      <section
        id="trimite-sesizare"
        className="scroll-mt-6 bg-bg-page px-5 py-16 md:py-20"
      >
        <div className="mx-auto grid max-w-7xl items-start gap-10 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16">
          <div className="pt-2">
            <h2 className="mt-3 font-serif text-3xl font-bold leading-tight text-brand-navy sm:text-4xl">
              Ai o sesizare?
            </h2>
            <p className="mt-4 max-w-md text-[15px] leading-7 text-text-secondary">
              Trimite-ne detaliile și datele tale de contact. Administratorul
              și Biroul executiv vor putea analiza sesizarea și actualiza
              stadiul ei.
            </p>
          </div>
          <ComplaintForm />
        </div>
      </section>

      <footer
        id="contact"
        className="site-footer scroll-mt-6 bg-brand-navy px-5 py-8 text-white"
      >
        <div className="mx-auto flex max-w-7xl flex-col gap-4 text-sm sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="font-serif text-lg font-bold">CȘE CNEAB</p>
            <p className="mt-1 text-white/65">
              Colegiul Național Economic „Andrei Bârseanu” · Brașov
            </p>
          </div>
          <nav
            aria-label="Navigare subsol"
            className="flex flex-wrap gap-5 text-white/75"
          >
            <a className="transition hover:text-white" href="#despre">
              Despre CȘE
            </a>
            <Link className="transition hover:text-white" href="/implica-te">
              Implică-te
            </Link>
            <a className="transition hover:text-white" href="#noutati">
              Noutăți
            </a>
            <Link className="transition hover:text-white" href="/evenimente">
              Evenimente
            </Link>
            <Link className="transition hover:text-white" href="/rezultate">
              Rezultate
            </Link>
            <Link className="transition hover:text-white" href="/sondaje">
              Sondaje
            </Link>
            <Link className="transition hover:text-white" href="/documente">
              Documente
            </Link>
            <Link className="transition hover:text-white" href="/intrebari-frecvente">
              Întrebări frecvente
            </Link>
            <Link className="transition hover:text-white" href="/contact">
              Contact
            </Link>
            <Link
              className="transition hover:text-white"
              href="/admin/login"
              prefetch={false}
            >
              Acces echipă
            </Link>
          </nav>
          <a className="text-white/75 transition hover:text-white" href="#top">
            Înapoi sus ↑
          </a>
        </div>
      </footer>
    </main>
  );
}

function SectionHeading({
  title,
  light = false,
}: {
  title: string;
  light?: boolean;
}) {
  return (
    <div className="text-center">
      <h2
        className={`font-serif text-3xl font-bold leading-tight sm:text-4xl ${
          light ? "text-white" : "text-brand-navy"
        }`}
      >
        {title}
      </h2>
      <span
        aria-hidden="true"
        className="brand-heading-rule mx-auto mt-4 block h-[3px] w-14"
      />
    </div>
  );
}
