import type { Metadata } from "next";
import Link from "next/link";
import { SiteFooter } from "@/components/site-footer";

export const metadata: Metadata = {
  title: "Confidențialitate | Consiliul Școlar al Elevilor CNEAB",
  description:
    "Ce date colectează formularele CȘE CNEAB, cine le primește și cum ceri ștergerea lor.",
  alternates: { canonical: "/confidentialitate" },
};

// Read when the site is built.
const contactEmail = process.env.PRIVACY_CONTACT_EMAIL?.trim();

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mt-8">
      <h2 className="font-serif text-2xl font-bold text-brand-navy">{title}</h2>
      <div className="mt-3 grid gap-3 text-base leading-7 text-text-secondary">
        {children}
      </div>
    </section>
  );
}

export default function PrivacyPage() {
  return (
    <main className="min-h-screen bg-bg-page text-text-primary">
      <div className="px-5 py-12">
        <article className="brand-card brand-card-gold mx-auto w-full max-w-3xl bg-bg-surface p-7 sm:p-10">
          <Link
            href="/"
            className="text-sm font-semibold text-brand-emerald transition hover:text-brand-navy"
          >
            ← Înapoi la site
          </Link>
          <h1 className="mt-6 font-serif text-3xl font-bold text-brand-navy sm:text-4xl">
            Confidențialitate
          </h1>
          <p className="mt-4 leading-7 text-text-secondary">
            Aici explicăm ce se întâmplă cu datele trimise prin formularele de idei,
            sesizări și contact ale Consiliului Școlar al Elevilor CNEAB.
          </p>

          <Section title="Ce date colectăm">
            <p>
              Mesajul, categoria și data trimiterii. La sesizări cerem numele și un
              e-mail sau un număr de telefon. La idei, numele și e-mailul sunt
              opționale. La formularul de contact cerem numele, e-mailul, subiectul
              și mesajul.
            </p>
            <p>
              Pentru a limita trimiterile repetate (cel mult 5 idei, sesizări și
              mesaje de contact pe zi, la un loc, din același browser) păstrăm amprente criptografice ale
              adresei IP și ale identificatorului din cookie-ul tehnic al site-ului,
              nu valorile însele. Numărătoarea zilnică nu este legată de mesajele
              trimise. Același cookie protejează și autentificarea echipei.
            </p>
          </Section>

          <Section title="De ce le folosim">
            <p>Pentru a analiza ideea, sesizarea sau mesajul și pentru a-ți răspunde.</p>
          </Section>

          <Section title="Cine le primește">
            <p>
              Ideile și sesizările: administratorul platformei și membrii Biroului executiv. Ei văd
              mesajul în panoul securizat și îl primesc integral pe e-mail, cu
              datele de contact pe care le-ai completat.
            </p>
            <p>
              Mesajele de contact sunt trimise pe e-mail la contact@csecneab.ro.
              Administratorul, președintele, secretarul și un vicepreședinte desemnat
              primesc în panou doar anunțul că a sosit un mesaj, fără datele și
              conținutul lui.
            </p>
            <p>
              Copiile trimise pe e-mail rămân în căsuțele personale ale
              destinatarilor și nu pot fi șterse de aplicație. Copiile de siguranță
              ale bazei de date conțin de asemenea mesajele.
            </p>
          </Section>

          <Section title="Cât timp le păstrăm">
            <p>
              Ideile și sesizările închise (rezolvate, arhivate sau respinse) sunt
              șterse automat după 12 luni de la închidere. Cele încă în lucru rămân
              salvate până sunt închise sau șterse de administrator.
            </p>
            <p>
              Un mesaj de contact este șters de pe site imediat ce a fost trimis pe
              e-mail. Dacă nu poate fi trimis, este șters după cel mult 30 de zile.
            </p>
            <p>
              Copiile de siguranță ale bazei de date se păstrează 30 de zile, așa
              că un mesaj șters mai poate exista în ele în acest interval.
            </p>
          </Section>

          <Section title="Măsurători de performanță">
            <p>
              Ca să știm dacă site-ul merge repede, browserul tău trimite cât a durat
              afișarea paginii, ce fel de pagină era și dacă e telefon sau
              calculator. Nu folosim cookie-uri pentru asta și nu trimitem adresa
              paginii sau ce ai scris. Păstrăm doar numărători zilnice, 30 de zile.
            </p>
          </Section>

          <Section title="Cum ceri ștergerea">
            {contactEmail ? (
              <p>
                Scrie Consiliului Școlar al Elevilor la{" "}
                <a
                  href={`mailto:${contactEmail}`}
                  className="font-semibold text-brand-emerald underline underline-offset-2"
                >
                  {contactEmail}
                </a>{" "}
                și spune-ne ce mesaj vrei șters. Cererea este rezolvată de
                administratorul platformei.
              </p>
            ) : (
              <p>
                Adresează-te Consiliului Școlar al Elevilor și spune ce mesaj vrei șters.
                Cererea este rezolvată de administratorul platformei.
              </p>
            )}
          </Section>
        </article>
      </div>
      <SiteFooter />
    </main>
  );
}
