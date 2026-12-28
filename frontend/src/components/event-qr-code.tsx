"use client";

import { useState } from "react";

import { downloadFile } from "@/lib/download";
import { qrCardSvg } from "@/lib/qr-card";

const PNG_SCALE = 2; // 2000px wide, sharp on an A4 poster

export function EventQrCode({ url, title, slug }: { url: string; title: string; slug: string }) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState("");
  const card = open ? qrCardSvg(url, title) : null;
  const source = card ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(card.svg)}` : "";

  function downloadPng() {
    if (!card) return;
    setError("");
    const failed = () => setError("Imaginea PNG nu a putut fi creată. Descarcă varianta SVG.");
    const image = new window.Image();
    image.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = card.width * PNG_SCALE;
      canvas.height = card.height * PNG_SCALE;
      const context = canvas.getContext("2d");
      if (!context) return failed();
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      canvas.toBlob((blob) => (blob ? downloadFile(blob, `${slug}-qr.png`) : failed()), "image/png");
    };
    image.onerror = failed;
    image.src = source;
  }

  return (
    <details
      className="motion-disclosure text-xs open:basis-full"
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary className="cursor-pointer font-semibold text-brand-emerald">Cod QR</summary>
      {card && (
        <div className="mt-3 grid max-w-xs gap-3 border border-border-subtle bg-bg-surface p-4">
          {/* A generated data URL: next/image has nothing to optimise. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={source}
            alt={`Cod QR către pagina evenimentului ${title}`}
            width={card.width}
            height={card.height}
            className="h-auto w-full"
          />
          <p className="break-all text-text-secondary">
            Codul duce la <a href={url} className="font-semibold underline">{url}</a>
          </p>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="admin-secondary-button"
              onClick={() =>
                downloadFile(new Blob([card.svg], { type: "image/svg+xml" }), `${slug}-qr.svg`)
              }
            >
              Descarcă SVG
            </button>
            <button type="button" className="admin-secondary-button" onClick={downloadPng}>
              Descarcă PNG
            </button>
          </div>
          {error && <p role="alert" className="text-alert-red">{error}</p>}
        </div>
      )}
    </details>
  );
}
