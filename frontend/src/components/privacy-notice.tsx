import Link from "next/link";

function PrivacyLink() {
  return (
    <Link
      href="/confidentialitate"
      className="font-semibold text-brand-emerald underline underline-offset-2"
    >
      Cum folosim datele tale
    </Link>
  );
}

export function PrivacyNotice() {
  return (
    <p className="mt-4 text-xs leading-5 text-text-secondary">
      Mesajul este primit de administratorul platformei și de membrii Biroului
      executiv, în panoul securizat și pe e-mail. După închidere, este păstrat 12
      luni. Poți trimite cel mult 5 mesaje pe zi, idei, sesizări și mesaje de
      contact la un loc. <PrivacyLink />
    </p>
  );
}

export function ContactPrivacyNotice() {
  return (
    <p className="mt-4 text-xs leading-5 text-text-secondary">
      Mesajul este trimis pe e-mail la contact@csecneab.ro și este șters de pe
      site după trimitere. Poți trimite cel mult 5 mesaje pe zi, idei, sesizări și
      mesaje de contact la un loc. <PrivacyLink />
    </p>
  );
}
