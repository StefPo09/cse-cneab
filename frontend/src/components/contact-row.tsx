export const contactLinkClass =
  "font-semibold text-brand-emerald underline underline-offset-2 break-words";

/** One line of the identification data; it belongs inside a <dl>. */
export function ContactRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1 px-5 py-4 sm:grid-cols-[11rem_1fr] sm:gap-4">
      <dt className="font-semibold text-brand-navy">{label}</dt>
      <dd className="min-w-0 break-words leading-7 text-text-secondary">{children}</dd>
    </div>
  );
}
