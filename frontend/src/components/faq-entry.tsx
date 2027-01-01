"use client";

import { memo, useEffect, useRef, useState } from "react";

import type { Faq } from "@/lib/api";
import { formatDate } from "@/lib/dates";

// Memoised: each keystroke in the search would render every answer again.
export const FaqEntry = memo(function FaqEntry({ faq }: { faq: Faq }) {
  const [open, setOpen] = useState(false);
  const panel = `faq-answer-${faq.id}`;
  const button = useRef<HTMLButtonElement>(null);

  // Search results link to one question, which only exists once the list arrived.
  useEffect(() => {
    if (window.location.hash !== `#faq-${faq.id}`) return;
    queueMicrotask(() => setOpen(true));
    button.current?.scrollIntoView({ block: "center" });
    button.current?.focus({ preventScroll: true });
  }, [faq.id]);

  return (
    <div id={`faq-${faq.id}`} className="border border-border-subtle bg-bg-surface">
      <h3>
        <button
          ref={button}
          type="button"
          id={`${panel}-button`}
          aria-expanded={open}
          aria-controls={panel}
          onClick={() => setOpen((current) => !current)}
          className="flex min-h-11 w-full items-center justify-between gap-4 px-5 py-4 text-left font-semibold text-brand-navy"
        >
          <span className="min-w-0 break-words">{faq.question}</span>
          <span aria-hidden="true" className="text-xl text-brand-emerald">
            {open ? "−" : "+"}
          </span>
        </button>
      </h3>
      <div
        id={panel}
        role="region"
        aria-labelledby={`${panel}-button`}
        hidden={!open}
        className="border-t border-border-subtle px-5 py-4"
      >
        <p className="whitespace-pre-line break-words text-[15px] leading-7 text-text-secondary">
          {faq.answer}
        </p>
        <p className="mt-3 text-xs text-text-secondary">
          Actualizat la {formatDate(faq.updated_at)}
        </p>
      </div>
    </div>
  );
});
