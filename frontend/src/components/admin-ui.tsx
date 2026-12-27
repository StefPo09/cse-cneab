import type { ReactNode } from "react";

export function SectionTitle({
  eyebrow,
  title,
  count,
}: {
  eyebrow?: string;
  title: string;
  count?: number;
}) {
  return (
    <div>
      {eyebrow && (
        <p className="text-xs font-bold uppercase tracking-[0.16em] text-brand-emerald">
          {eyebrow}
        </p>
      )}
      <h2 className="mt-1 flex items-center gap-3 font-serif text-2xl font-bold text-brand-navy">
        {title}
        {count !== undefined && count > 0 && (
          <span className="rounded-full bg-brand-emerald px-2.5 py-1 font-sans text-xs text-white">
            {count}
          </span>
        )}
      </h2>
      <span
        aria-hidden="true"
        className="brand-heading-rule mt-3 block h-0.5 w-16"
      />
    </div>
  );
}

export function Field({
  label,
  full = false,
  children,
}: {
  label: string;
  full?: boolean;
  children: ReactNode;
}) {
  return (
    <label className={`grid gap-1.5 text-sm font-medium ${full ? "sm:col-span-2" : ""}`}>
      {label}
      {children}
    </label>
  );
}
