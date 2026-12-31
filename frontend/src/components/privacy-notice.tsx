import Link from "next/link";

export function PrivacyNotice() {
  return (
    <p className="mt-4 text-xs leading-5 text-text-secondary">
      Mesajul este primit de administratorul platformei și de membrii Biroului
      Executiv, în panoul securizat și pe e-mail. După închidere, este păstrat 12
      luni. Poți trimite cel mult 5 mesaje pe zi, idei și sesizări la un loc.{" "}
      <Link
        href="/confidentialitate"
        className="font-semibold text-brand-emerald underline underline-offset-2"
      >
        Cum folosim datele tale
      </Link>
    </p>
  );
}
