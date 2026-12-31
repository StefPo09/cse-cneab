"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";

import { getMedia, uploadMedia } from "@/lib/admin-api";
import type { MediaAsset } from "@/lib/api";
import { isMediaUrl, mediaVariant } from "@/lib/media";

export const MEDIA_ACCEPT = {
  image: "image/jpeg,image/png,image/webp",
  document: ".pdf,.docx,.xlsx,.pptx,.odt,.ods,.odp",
} as const;

export const MEDIA_HINT = {
  image:
    "JPEG, PNG sau WebP, cel mult 8 MB. Încarcă doar imagini pe care CȘE are dreptul și acordul să le publice.",
  document:
    "PDF, DOCX, XLSX, PPTX, ODT, ODS sau ODP, cel mult 10 MB. Verifică să nu conțină date personale.",
} as const;


export function MediaThumbnail({ url, widths = [] }: { url: string; widths?: number[] }) {
  return (
    <Image
      src={mediaVariant(url, widths, 320)}
      alt=""
      width={160}
      height={90}
      unoptimized
      className="h-[90px] w-40 border border-border-subtle bg-bg-page object-contain"
    />
  );
}

/** Upload controls: the file, and for images its alternative text. */
export function MediaUploader({
  kind,
  onUploaded,
}: {
  kind: "image" | "document";
  onUploaded: (asset: MediaAsset) => void | Promise<void>;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [alt, setAlt] = useState("");
  const [decorative, setDecorative] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function upload() {
    const file = fileInput.current?.files?.[0];
    if (!file) return setError("Alege mai întâi un fișier.");
    if (kind === "image" && !decorative && !alt.trim()) {
      return setError("Scrie un text alternativ sau marchează imaginea ca decorativă.");
    }
    setBusy(true);
    setError("");
    try {
      const asset = await uploadMedia(file, kind, { alt: alt.trim(), decorative });
      if (fileInput.current) fileInput.current.value = "";
      setAlt("");
      setDecorative(false);
      await onUploaded(asset);
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : "Încărcarea nu a reușit.");
    } finally {
      setBusy(false);
    }
  }

  // Not a form: this sits inside the content forms, so Enter must not send them.
  return (
    <div className="grid gap-2">
      <input
        ref={fileInput}
        type="file"
        accept={MEDIA_ACCEPT[kind]}
        aria-label={kind === "image" ? "Imagine de încărcat" : "Document de încărcat"}
        className="admin-file-input"
      />
      <p className="text-xs font-normal text-text-secondary">{MEDIA_HINT[kind]}</p>
      {kind === "image" && (
        <>
          <input
            value={alt}
            onChange={(event) => setAlt(event.target.value)}
            onKeyDown={(event) => event.key === "Enter" && event.preventDefault()}
            disabled={decorative}
            maxLength={300}
            aria-label="Text alternativ"
            placeholder="Text alternativ: ce se vede în imagine"
            className="admin-input"
          />
          <label className="flex items-center gap-2 text-sm font-normal">
            <input
              type="checkbox"
              checked={decorative}
              onChange={(event) => setDecorative(event.target.checked)}
            />
            Imagine decorativă (nu transmite informații)
          </label>
        </>
      )}
      <button type="button" onClick={upload} disabled={busy} className="admin-secondary-button w-fit">
        {busy ? "Se încarcă..." : "Încarcă fișierul"}
      </button>
      {error && (
        <p role="alert" className="text-sm text-alert-red">
          {error}
        </p>
      )}
    </div>
  );
}

/**
 * A link field of a content form that can also be filled from the media library.
 * External links keep working. The value is sent with the form under `name`.
 */
export function MediaField({
  name,
  label,
  kind,
  defaultValue,
  required,
  full,
  httpsOnly = false,
  canUpload = true,
  fileNameField,
  defaultFileName,
}: {
  name: string;
  label: string;
  kind: "image" | "document";
  defaultValue?: string | null;
  required?: boolean;
  full?: boolean;
  /** Only for new content: saved links may predate the HTTPS rule. */
  httpsOnly?: boolean;
  canUpload?: boolean;
  /** Also sends the name of the chosen upload, for documents. */
  fileNameField?: string;
  defaultFileName?: string | null;
}) {
  const root = useRef<HTMLFieldSetElement>(null);
  const [value, setValue] = useState(defaultValue ?? "");
  const [chosen, setChosen] = useState<MediaAsset | null>(null);
  const [open, setOpen] = useState(false);
  const [library, setLibrary] = useState<MediaAsset[] | null>(null);
  const [error, setError] = useState("");

  // form.reset() does not touch React state.
  useEffect(() => {
    const form = root.current?.closest("form");
    const reset = () => {
      setValue(defaultValue ?? "");
      setChosen(null);
      setOpen(false);
    };
    form?.addEventListener("reset", reset);
    return () => form?.removeEventListener("reset", reset);
  }, [defaultValue]);

  function choose(asset: MediaAsset) {
    if (value && value !== asset.url && !window.confirm("Înlocuiești fișierul actual?")) return;
    setValue(asset.url);
    setChosen(asset);
    setOpen(false);
  }

  async function showLibrary() {
    setOpen(true);
    setError("");
    try {
      setLibrary(await getMedia({ kind }));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Biblioteca nu a putut fi încărcată.");
    }
  }

  const previewable = kind === "image" && /^(https?:\/\/[^/]+\/.+|\/api\/v1\/media\/files\/.+)/.test(value);
  const fileName = chosen?.original_name ?? (value === defaultValue ? defaultFileName : null);

  return (
    <fieldset ref={root} className={`grid min-w-0 gap-2 text-sm font-medium ${full ? "sm:col-span-2" : ""}`}>
      <span aria-hidden="true">{label}</span>
      <input
        name={name}
        value={value}
        onChange={(event) => {
          setValue(event.target.value);
          setChosen(null);
        }}
        required={required}
        maxLength={500}
        pattern={`(${httpsOnly ? "https" : "https?"}://.+|/api/v1/media/files/.+)`}
        title="Un link HTTPS sau un fișier din bibliotecă."
        aria-label={label}
        placeholder="https://..."
        className="admin-input"
      />
      {fileNameField && (
        <input
          type="hidden"
          name={fileNameField}
          value={fileName ?? (isMediaUrl(value) ? "" : (value.split("/").pop() ?? ""))}
        />
      )}
      {previewable && <MediaThumbnail url={value} />}
      {chosen && <p className="text-xs font-normal text-text-secondary">Ales: {chosen.original_name}</p>}
      <div className="flex flex-wrap gap-3 text-xs">
        {canUpload && (
          <button
            type="button"
            aria-expanded={open}
            onClick={() => (open ? setOpen(false) : void showLibrary())}
            className="font-semibold text-brand-emerald underline underline-offset-2"
          >
            {open ? "Închide biblioteca" : "Încarcă sau alege din bibliotecă"}
          </button>
        )}
        {value && (
          <button
            type="button"
            onClick={() => {
              if (window.confirm("Scoți fișierul din acest conținut?")) {
                setValue("");
                setChosen(null);
              }
            }}
            className="font-semibold text-alert-red hover:underline"
          >
            Elimină
          </button>
        )}
      </div>
      {open && (
        <div className="grid gap-3 border border-border-subtle bg-bg-page p-3">
          <MediaUploader kind={kind} onUploaded={choose} />
          {error && (
            <p role="alert" className="text-sm text-alert-red">
              {error}
            </p>
          )}
          {library && library.length === 0 && (
            <p className="text-xs font-normal text-text-secondary">Biblioteca nu are încă fișiere.</p>
          )}
          <ul className="flex max-h-64 flex-wrap gap-2 overflow-y-auto">
            {library?.map((asset) => (
              <li key={asset.id}>
                <button
                  type="button"
                  onClick={() => choose(asset)}
                  aria-label={`Alege ${asset.original_name}`}
                  className="grid max-w-44 gap-1 border border-border-subtle bg-bg-surface p-2 text-left text-xs hover:border-brand-emerald"
                >
                  {asset.kind === "image" && <MediaThumbnail url={asset.url} widths={asset.widths} />}
                  <span className="break-all">{asset.original_name}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </fieldset>
  );
}
