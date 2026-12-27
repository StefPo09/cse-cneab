import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Adresă IP blocată | Consiliul Elevilor CNEAB",
  robots: { index: false, follow: false },
};

export default function IpBlockedPage() {
  return (
    <main className="grid min-h-screen place-items-center bg-bg-page px-5 py-12">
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
          Adresă IP blocată
        </h1>
        <p className="mt-4 text-base leading-7 text-text-secondary">
          Adresa IP de la care încerci să accesezi platforma a fost blocată
          permanent după prea multe încercări nereușite de autentificare.
        </p>
        <p className="mt-3 text-base leading-7 text-text-secondary">
          Pentru a solicita deblocarea, contactează administratorul platformei
          prin canalele oficiale ale Colegiului. Blocarea va rămâne activă până
          când administratorul elimină adresa din lista de IP-uri blocate.
        </p>
        <Link
          href="/"
          className="mt-8 inline-flex min-h-11 items-center justify-center rounded-sm bg-brand-emerald px-6 py-3 text-sm font-semibold text-white transition hover:bg-brand-navy"
        >
          Înapoi la pagina principală
        </Link>
      </section>
    </main>
  );
}
