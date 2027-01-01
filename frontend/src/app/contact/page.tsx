import type { Metadata } from "next";
import Link from "next/link";

import { ContactForm } from "@/components/contact-form";
import { ContactRow, contactLinkClass } from "@/components/contact-row";
import { NewsHeader } from "@/components/news-header";
import { ServerContactPresident } from "@/components/server/public-content";
import { siteUrl } from "@/lib/site";

// Where each value comes from and who gets the messages: reference/contact-page.md.
export const metadata: Metadata = {
  title: "Contact | Consiliul Școlar al Elevilor CNEAB",
  description:
    "Datele de identificare și formularul de contact ale Consiliului Școlar al Elevilor CNEAB.",
  alternates: { canonical: "/contact" },
};

function ExternalLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a className={contactLinkClass} href={href} target="_blank" rel="noopener noreferrer">
      {children}
    </a>
  );
}

export default function ContactPage() {
  return (
    <main className="min-h-screen bg-bg-page text-text-primary">
      <NewsHeader />

      <div className="brand-hero px-5 py-14 text-white md:py-20">
        <div className="mx-auto max-w-4xl">
          <h1 className="font-serif text-4xl font-bold leading-tight sm:text-5xl">Contact</h1>
          <p className="mt-5 max-w-2xl text-base leading-7 text-white/85 sm:text-lg">
            Ai o întrebare sau o sugestie despre colegiu, viața de elev sau consiliu? Scrie-ne.
          </p>
        </div>
      </div>

      <div className="mx-auto max-w-4xl px-5 pb-16">
        <section aria-labelledby="date-de-identificare" className="mt-12">
          <h2
            id="date-de-identificare"
            className="font-serif text-2xl font-bold text-brand-navy sm:text-3xl"
          >
            Date de identificare
          </h2>
          <dl className="brand-card mt-4 divide-y divide-border-subtle bg-bg-surface text-base">
            <ContactRow label="Nume complet">
              Consiliul Școlar al Elevilor din cadrul Colegiului Național Economic „Andrei
              Bârseanu” Brașov
            </ContactRow>
            <ContactRow label="Tip entitate">
              Structură consultativă, independentă, fără personalitate juridică, în subordinea{" "}
              <ExternalLink href="https://brasov.consiliulelevilor.ro/">
                Consiliului Județean al Elevilor Brașov
              </ExternalLink>{" "}
              (și a{" "}
              <ExternalLink href="https://consiliulelevilor.ro/">
                Consiliului Național al Elevilor
              </ExternalLink>
              )
            </ContactRow>
            <ServerContactPresident />
            <ContactRow label="Adresă">
              Strada Școlii nr. 11, Etaj 2, Sala A2, Brașov, jud. Brașov, România, 500059
            </ContactRow>
            <ContactRow label="Website">
              <a className={contactLinkClass} href={siteUrl}>
                {siteUrl}
              </a>
            </ContactRow>
            <ContactRow label="Mobil">
              <a className={contactLinkClass} href="tel:+40742583105">
                +40 742 583 105
              </a>
            </ContactRow>
            <ContactRow label="Instagram/TikTok">
              @cne.andrei_barseanu:{" "}
              <ExternalLink href="https://www.instagram.com/cne.andrei_barseanu">
                Instagram
              </ExternalLink>
              {" · "}
              <ExternalLink href="https://www.tiktok.com/@cne.andrei_barseanu">TikTok</ExternalLink>
            </ContactRow>
          </dl>
        </section>

        <section id="formular" aria-labelledby="formular-de-contact" className="mt-12 scroll-mt-6">
          <h2
            id="formular-de-contact"
            className="font-serif text-2xl font-bold text-brand-navy sm:text-3xl"
          >
            Formular de contact
          </h2>
          <p className="mt-3 text-base leading-7 text-text-secondary">
            Pentru o sesizare folosește{" "}
            <Link className={contactLinkClass} href="/#trimite-sesizare">
              formularul de sesizări
            </Link>
            .
          </p>
          <ContactForm />
        </section>
      </div>

      <footer className="site-footer bg-brand-navy px-5 py-8 text-white">
        <div className="mx-auto flex max-w-4xl flex-col gap-3 text-sm sm:flex-row sm:items-center sm:justify-between">
          <p className="font-semibold">CȘE CNEAB · Contact</p>
          <Link className="text-white/75 transition hover:text-white" href="/">
            Înapoi la pagina principală
          </Link>
        </div>
      </footer>
    </main>
  );
}
