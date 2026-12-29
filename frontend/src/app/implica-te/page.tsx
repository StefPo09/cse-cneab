import type { Metadata } from "next";
import Link from "next/link";

import { NewsHeader } from "@/components/news-header";

// Who may change this text and what needs approval: reference/get-involved-page.md.
export const metadata: Metadata = {
  title: "Implică-te | Consiliul Elevilor CNEAB",
  description:
    "Cum poți participa la viața școlii alături de CȘE CNEAB: idei, sesizări, evenimente, proiecte și sondaje.",
  alternates: { canonical: "/implica-te" },
};

const starts = [
  {
    need: "Am o idee sau o întrebare",
    text: "O propunere pentru școală, o activitate pe care o vrei, ceva ce nu îți e clar.",
    href: "/#trimite-idee",
    action: "Trimite o idee sau o întrebare",
  },
  {
    need: "Vreau să semnalez o problemă",
    text: "O situație care te afectează și despre care vrei să fii contactat.",
    href: "/#trimite-sesizare",
    action: "Trimite o sesizare",
  },
  {
    need: "Vreau să particip",
    text: "La evenimentele și activitățile anunțate de consiliu.",
    href: "/evenimente",
    action: "Vezi evenimentele",
  },
  {
    need: "Vreau să fiu la curent",
    text: "Anunțuri și noutăți publicate de consiliu.",
    href: "/noutati",
    action: "Citește noutățile",
  },
];

const linkClass = "font-semibold text-brand-emerald underline underline-offset-2";

function Section({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="mt-12">
      <h2 id={id} className="font-serif text-2xl font-bold text-brand-navy sm:text-3xl">
        {title}
      </h2>
      <div className="mt-4 grid gap-3 text-base leading-7 text-text-secondary">
        {children}
      </div>
    </section>
  );
}

export default function GetInvolvedPage() {
  return (
    <main className="min-h-screen bg-bg-page text-text-primary">
      <NewsHeader />

      <div className="brand-hero px-5 py-14 text-white md:py-20">
        <div className="mx-auto max-w-4xl">
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-brand-gold">
            Ghid pentru elevi
          </p>
          <h1 className="mt-3 font-serif text-4xl font-bold leading-tight sm:text-5xl">
            Implică-te
          </h1>
          <p className="mt-5 max-w-2xl text-base leading-7 text-white/85 sm:text-lg">
            Cum îți poți face vocea auzită și cum poți lua parte la ce face
            Consiliul Școlar al Elevilor. Participarea este voluntară și poți
            începe cu un singur pas.
          </p>
        </div>
      </div>

      <div className="mx-auto max-w-4xl px-5 pb-16">
        <Section id="de-unde-incep" title="Nu știi de unde să începi?">
          <ul className="grid gap-4 sm:grid-cols-2">
            {starts.map((start) => (
              <li
                key={start.href}
                className="brand-card brand-card-gold flex flex-col bg-bg-surface p-5"
              >
                <h3 className="font-serif text-lg font-bold text-brand-navy">
                  {start.need}
                </h3>
                <p className="mt-2 flex-1 text-sm leading-6">{start.text}</p>
                <Link href={start.href} className={`mt-3 flex min-h-11 items-center text-sm ${linkClass}`}>
                  {start.action}
                </Link>
              </li>
            ))}
          </ul>
        </Section>

        <Section id="reprezentare" title="Ce înseamnă reprezentarea elevilor">
          <p>
            Consiliul Școlar al Elevilor de la CNEAB este format din elevi care
            își asumă să își reprezinte colegii: le duc ideile în discuție și
            construiesc punți între elevi, profesori și conducerea Colegiului.
          </p>
          <p>
            Nu orice propunere poate fi pusă în practică. Un mesaj trimis
            consiliului nu garantează un anumit rezultat.
          </p>
        </Section>

        <Section id="idee" title="Cum trimiți o idee">
          <ol className="grid list-decimal gap-2 pl-5">
            <li>
              Deschide <Link href="/#trimite-idee" className={linkClass}>formularul de idei</Link>.
            </li>
            <li>Alege o categorie și scrie mesajul.</li>
            <li>
              Numele și e-mailul sunt opționale. Fără o adresă de e-mail, nu
              avem cum să îți răspundem.
            </li>
            <li>Apasă „Trimite ideea”.</li>
          </ol>
        </Section>

        <Section id="sesizare" title="Când trimiți o sesizare">
          <p>
            Folosește sesizarea pentru o problemă pe care vrei să o semnalezi și
            pentru care Biroul Executiv trebuie să te poată contacta.
          </p>
          <ol className="grid list-decimal gap-2 pl-5">
            <li>
              Deschide <Link href="/#trimite-sesizare" className={linkClass}>formularul de sesizări</Link>.
            </li>
            <li>Completează numele și cel puțin un e-mail sau un număr de telefon.</li>
            <li>Descrie situația cât mai clar și trimite.</li>
          </ol>
          <p className="border-l-4 border-alert-red bg-alert-red-bg p-4">
            Formularele nu sunt un canal de urgență. Dacă tu sau altcineva este
            în pericol, sună la 112 sau cere imediat ajutorul unui adult din
            școală.
          </p>
        </Section>

        <Section id="dupa-trimitere" title="Ce se întâmplă după ce trimiți">
          <ul className="grid list-disc gap-2 pl-5">
            <li>Mesajul este salvat în panoul securizat al consiliului.</li>
            <li>
              Administratorul platformei și membrii Biroului Executiv sunt
              anunțați în panou și pe e-mail. Sesizările sunt marcate ca
              importante.
            </li>
            <li>
              Ei pot actualiza stadiul mesajului. Stadiul nu se poate urmări pe
              site și nu primești un e-mail automat de confirmare.
            </li>
            <li>Nu există un termen de răspuns stabilit.</li>
          </ul>
          <p>
            <Link href="/confidentialitate" className={linkClass}>
              Cum folosim datele din formulare
            </Link>
          </p>
        </Section>

        <Section id="participare" title="Evenimente, proiecte și sondaje">
          <ul className="grid list-disc gap-2 pl-5">
            <li>
              <Link href="/evenimente" className={linkClass}>Calendarul de evenimente</Link>: deschide un
              eveniment pentru detalii și ca să îl adaugi în calendarul tău.
            </li>
            <li>
              <Link href="/noutati" className={linkClass}>Noutățile consiliului</Link>: aici urmărești
              anunțurile publicate, inclusiv despre proiecte și voluntariat.
            </li>
            <li>
              <Link href="/sondaje" className={linkClass}>Sondajele deschise</Link>: spune ce preferi
              atunci când consiliul cere opinii.
            </li>
            <li>
              <Link href="/rezultate" className={linkClass}>Proiecte și rezultate</Link>: vezi ce s-a
              făcut până acum.
            </li>
          </ul>
          <p>
            Dacă un anunț nu spune cum te poți înscrie, întreabă prin{" "}
            <Link href="/#trimite-idee" className={linkClass}>formularul de idei</Link>.
          </p>
        </Section>

        <Section id="reprezentanti" title="Reprezentanți și persoane de contact">
          <p>
            Site-ul nu publică o listă a reprezentanților claselor și nici date
            de contact ale acestora.
          </p>
          <p>
            Membrii Biroului Executiv sunt prezentați pe{" "}
            <Link href="/echipa" className={linkClass}>pagina echipei</Link>. Unele profiluri includ date
            de contact adăugate public de membru.
          </p>
        </Section>

        <Section id="alegeri" title="Alegeri, roluri și eligibilitate">
          <p>
            Această pagină nu stabilește date de alegeri, condiții de
            eligibilitate sau proceduri. Pentru informații oficiale, consultă{" "}
            <Link href="/documente" className={linkClass}>documentele publicate</Link> și{" "}
            <Link href="/noutati" className={linkClass}>noutățile consiliului</Link>.
          </p>
        </Section>
      </div>

      <footer className="site-footer bg-brand-navy px-5 py-8 text-white">
        <div className="mx-auto flex max-w-4xl flex-col gap-3 text-sm sm:flex-row sm:items-center sm:justify-between">
          <p className="font-semibold">CȘE CNEAB · Implică-te</p>
          <Link className="text-white/75 transition hover:text-white" href="/">
            Înapoi la pagina principală
          </Link>
        </div>
      </footer>
    </main>
  );
}
