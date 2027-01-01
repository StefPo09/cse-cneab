"use client";

import { useId, useRef, useState } from "react";
import { flushSync } from "react-dom";

const optionStyle =
  "block w-full border border-border-subtle px-4 py-3 text-left text-sm font-semibold text-brand-navy transition hover:border-brand-emerald hover:text-brand-emerald";

// Web compose pages: they open a new message with the recipient filled in.
const WEB_MAIL = [
  { name: "Gmail", address: "https://mail.google.com/mail/?view=cm&fs=1&to=" },
  { name: "Outlook", address: "https://outlook.live.com/mail/0/deeplink/compose?to=" },
  { name: "Yahoo Mail", address: "https://compose.mail.yahoo.com/?to=" },
];

const buttonStyle =
  "border border-brand-emerald px-4 py-2 text-sm font-semibold text-brand-emerald hover:bg-brand-emerald hover:text-white";

export function EmailAppChooser({
  email,
  className = buttonStyle,
  children = "Trimite e-mail",
}: {
  email: string;
  className?: string;
  children?: React.ReactNode;
}) {
  // A page can have two: the footer's and a member's.
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [copyResult, setCopyResult] = useState("");
  // Kept out of the page until asked for: every page has this in its footer,
  // and a closed dialog would still add a heading and links to the HTML.
  const [isOpen, setIsOpen] = useState(false);
  const mailto = `mailto:${email}`;
  const close = () => dialog.current?.close();

  async function copyAddress() {
    try {
      await navigator.clipboard.writeText(email);
      setCopyResult("Adresa a fost copiată.");
    } catch {
      setCopyResult("Adresa nu a putut fi copiată. Selecteaz-o și copiaz-o manual.");
    }
  }

  return (
    <>
      {/* A real mailto link, so it still works before the page's script runs. */}
      <a
        href={mailto}
        aria-haspopup="dialog"
        onClick={(event) => {
          event.preventDefault();
          // Rendered first, so the dialog can move focus into its content.
          flushSync(() => setIsOpen(true));
          dialog.current?.showModal();
        }}
        className={className}
      >
        {children}
      </a>
      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        onClose={() => {
          setCopyResult("");
          setIsOpen(false);
        }}
        onClick={(event) => {
          // Only the backdrop: the content covers the whole dialog box.
          if (event.target === event.currentTarget) close();
        }}
        className="m-auto w-[min(24rem,calc(100%-2rem))] border border-border-subtle bg-bg-surface p-0 text-text-primary backdrop:bg-brand-navy/60"
      >
        {isOpen && (
          <div className="p-6">
            <h2 id={titleId} className="font-serif text-2xl font-bold text-brand-navy">
              Cu ce trimiți <span className="whitespace-nowrap">e-mailul</span>?
            </h2>
            <p className="mt-2 break-all text-sm text-text-secondary">{email}</p>
            <ul className="mt-5 grid gap-2">
              {WEB_MAIL.map((app) => (
                <li key={app.name}>
                  <a
                    href={`${app.address}${encodeURIComponent(email)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={close}
                    className={optionStyle}
                  >
                    {app.name}
                  </a>
                </li>
              ))}
              <li>
                <a href={mailto} onClick={close} className={optionStyle}>
                  Altă aplicație de pe dispozitiv
                </a>
              </li>
              <li>
                <button type="button" onClick={copyAddress} className={optionStyle}>
                  Copiază adresa
                </button>
              </li>
            </ul>
            <p role="status" className="mt-3 text-sm text-text-secondary">
              {copyResult}
            </p>
            <button
              type="button"
              onClick={close}
              className="mt-3 text-sm font-semibold text-brand-navy underline hover:text-brand-emerald"
            >
              Renunță
            </button>
          </div>
        )}
      </dialog>
    </>
  );
}
