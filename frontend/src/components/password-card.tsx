import Link from "next/link";

export const inputClass =
  "border border-border-subtle bg-bg-page px-3.5 py-3 outline-none transition focus:border-brand-emerald focus:ring-2 focus:ring-brand-emerald/15";
export const buttonClass =
  "bg-brand-emerald px-5 py-3 text-sm font-semibold text-white transition hover:bg-brand-navy disabled:cursor-wait disabled:opacity-60";

export function PasswordCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="brand-card brand-card-gold w-full max-w-md bg-bg-surface p-7 sm:p-9">
      <Link
        href="/admin/login"
        className="text-sm font-semibold text-brand-emerald transition hover:text-brand-navy"
      >
        ← Înapoi la autentificare
      </Link>
      <h1 className="mt-8 font-serif text-3xl font-bold text-brand-navy">{title}</h1>
      {children}
    </section>
  );
}
