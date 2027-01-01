import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter } from "@/components/site-footer";

export const metadata: Metadata = {
  title: "Browser blocat | Consiliul Școlar al Elevilor CNEAB",
  robots: { index: false, follow: false },
};

export default function IpBlockedPage() {
  return (
    <main className="flex min-h-screen flex-col bg-bg-page">
      <div className="grid flex-1 place-items-center px-5 py-12">
        <section
          aria-labelledby="blocked-heading"
          className="brand-card brand-card-gold w-full max-w-xl bg-bg-surface p-7 text-center sm:p-10"
        >
          <div
            aria-hidden="true"
            className="mx-auto grid size-14 place-items-center rounded-full bg-alert-red-bg text-2xl font-bold text-alert-red"
          >
            !
          </div>
          <h1
            id="blocked-heading"
            className="mt-6 font-serif text-3xl font-bold text-brand-navy"
          >
            Browser blocat
          </h1>
          <p className="mt-4 text-base leading-7 text-text-secondary">
            Profilul acestui browser a fost blocat
            permanent după prea multe încercări nereușite de autentificare.
          </p>
          <p className="mt-3 text-base leading-7 text-text-secondary">
            Pentru a solicita deblocarea, contactează administratorul platformei
            prin canalele oficiale ale Colegiului. Blocarea va rămâne activă până
            când administratorul elimină înregistrarea browserului din baza de date.
          </p>
          <Link
            href="/"
            className="mt-8 inline-flex min-h-11 items-center justify-center rounded-sm bg-brand-emerald px-6 py-3 text-sm font-semibold text-white transition hover:bg-brand-navy"
          >
            Înapoi la pagina principală
          </Link>
        </section>
      </div>
      <SiteFooter />
    </main>
  );
}
