import Image from "next/image";
import Link from "next/link";
import { SearchLink } from "@/components/search-link";

export function NewsHeader({ backToHome = false }: { backToHome?: boolean }) {
  return (
    <header className="site-header">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-5 py-4 lg:px-8">
        <Link
          href="/"
          className="flex items-center gap-3"
          aria-label="CȘE CNEAB - Acasă"
        >
          <Image
            src="/cse-cneab-logo.png"
            alt="Sigla oficială CȘE CNEAB"
            width={56}
            height={56}
            className="size-14 object-contain"
          />
          <span className="leading-tight">
            <span className="block font-serif text-lg font-bold text-brand-navy sm:text-xl">
              CȘE CNEAB
            </span>
            <span className="mt-1 block text-[11px] text-text-secondary">
              Colegiul Național Economic · Brașov
            </span>
          </span>
        </Link>
        <nav
          aria-label="Navigare site"
          className="flex w-full flex-wrap justify-between gap-1 sm:w-auto sm:gap-5"
        >
          <Link className="site-nav-link hidden min-h-11 items-center px-1 py-2 sm:flex sm:px-2" href="/">
            Acasă
          </Link>
          {backToHome ? (
            <Link className="site-nav-link flex min-h-11 items-center px-1 py-2 sm:px-2" href="/noutati">
              Noutăți
            </Link>
          ) : (
            <Link className="site-nav-link flex min-h-11 items-center px-1 py-2 sm:px-2" href="/evenimente">
              Evenimente
            </Link>
          )}
          <Link className="site-nav-link flex min-h-11 items-center px-1 py-2 sm:px-2" href="/rezultate">
            Rezultate
          </Link>
          <Link className="site-nav-link flex min-h-11 items-center px-1 py-2 sm:px-2" href="/implica-te">
            Implică-te
          </Link>
          <SearchLink />
        </nav>
      </div>
    </header>
  );
}
