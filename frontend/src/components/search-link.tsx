import Link from "next/link";

/** The search entry point of the public headers. */
export function SearchLink({ className = "" }: { className?: string }) {
  return (
    <Link
      href="/cautare"
      aria-label="Caută pe site"
      title="Caută pe site"
      className={`flex size-11 shrink-0 items-center justify-center rounded-sm border border-border-subtle text-brand-navy transition hover:border-brand-navy ${className}`}
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 24 24"
        className="size-5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      >
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-4-4" />
      </svg>
    </Link>
  );
}
