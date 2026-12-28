"use client";

import { useState, useSyncExternalStore } from "react";

const buttonClass =
  "inline-flex items-center border border-brand-navy px-4 py-2 text-sm font-semibold text-brand-navy transition hover:bg-brand-navy hover:text-white";

const subscribe = () => () => {};
const hasNativeShare = () => typeof navigator.share === "function";

export function ShareActions({ title, url }: { title: string; url: string }) {
  // Known only in the browser; the server renders the fallback actions.
  const nativeShare = useSyncExternalStore(subscribe, hasNativeShare, () => false);
  const [status, setStatus] = useState<"idle" | "copied" | "copy-failed" | "share-failed">("idle");

  async function share() {
    setStatus("idle");
    try {
      await navigator.share({ title, text: title, url });
    } catch (error) {
      // Closing the share sheet is not a failure.
      if ((error as Error).name !== "AbortError") setStatus("share-failed");
    }
  }

  async function copy() {
    try {
      // `clipboard` is missing on insecure origins, which also lands here.
      await navigator.clipboard.writeText(url);
      setStatus("copied");
    } catch {
      setStatus("copy-failed");
    }
  }

  return (
    <div role="group" aria-label="Distribuie pagina" className="mt-8">
      <div className="flex flex-wrap items-center gap-3">
        {nativeShare && (
          <button type="button" onClick={share} className={buttonClass}>
            Distribuie
          </button>
        )}
        <button type="button" onClick={copy} className={buttonClass}>
          Copiază linkul
        </button>
        <a
          href={`https://wa.me/?text=${encodeURIComponent(`${title}\n${url}`)}`}
          target="_blank"
          rel="noopener noreferrer"
          className={buttonClass}
        >
          Trimite pe WhatsApp
        </a>
      </div>
      <p role="status" className="mt-2 text-sm text-text-secondary">
        {status === "copied" && "Linkul a fost copiat."}
        {status === "copy-failed" && (
          <>
            Linkul nu a putut fi copiat. Copiază-l manual:{" "}
            <span className="select-all break-all font-semibold text-brand-navy">{url}</span>
          </>
        )}
        {status === "share-failed" && "Distribuirea nu a reușit. Poți copia linkul."}
      </p>
    </div>
  );
}
