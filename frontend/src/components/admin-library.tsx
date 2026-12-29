"use client";

import { useCallback, useState } from "react";

import { LoadError } from "@/components/load-error";
import { AdminListSkeleton } from "@/components/skeleton";
import { AdminNotice, formatDate, useAdminAction } from "@/components/admin-shared";
import { Field, SectionTitle } from "@/components/admin-ui";
import { MediaThumbnail, MediaUploader } from "@/components/media-field";
import { deleteMedia, getMedia, purgeMedia, restoreMedia, updateMedia } from "@/lib/admin-api";
import type { MediaAsset } from "@/lib/api";
import { useResource } from "@/lib/use-resource";

const USAGE_LABELS = {
  post: "articol",
  event: "eveniment",
  team_member: "profil",
  document: "document",
} as const;

function formatSize(bytes: number) {
  return bytes < 1024 * 1024
    ? `${Math.max(1, Math.round(bytes / 1024))} KB`
    : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function AdminMedia({ isAdmin }: { isAdmin: boolean }) {
  const [kind, setKind] = useState<"" | "image" | "document">("");
  const [search, setSearch] = useState("");
  const [trash, setTrash] = useState(false);
  const [uploadKind, setUploadKind] = useState<"image" | "document">("image");
  const load = useCallback(
    () => getMedia({ kind: kind || undefined, q: search, deleted: trash }),
    [kind, search, trash],
  );
  const media = useResource(load);
  const { busy, error, notice, run } = useAdminAction(media.refresh);

  return (
    <div className="space-y-8">
      <AdminNotice error={error || (media.data ? media.error?.message : "")} notice={notice} />
      <section id="media" className="admin-panel scroll-mt-6 p-5 sm:p-7">
        <SectionTitle eyebrow="Fișiere încărcate" title="Bibliotecă media" />
        <p className="mt-3 text-sm text-text-secondary">
          Un fișier devine public numai când îl folosește un conținut publicat.
        </p>

        <div className="mt-5 grid gap-3 border border-border-subtle p-4">
          {isAdmin && (
            <Field label="Tip de fișier">
              <select
                value={uploadKind}
                onChange={(event) => setUploadKind(event.target.value as "image" | "document")}
                className="admin-input"
              >
                <option value="image">Imagine</option>
                <option value="document">Document</option>
              </select>
            </Field>
          )}
          <MediaUploader
            key={uploadKind}
            kind={uploadKind}
            onUploaded={async () => {
              await run(async () => {}, "Fișierul a fost încărcat.");
            }}
          />
        </div>

        <form
          role="search"
          className="mt-6 flex flex-wrap items-end gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            setSearch(String(new FormData(event.currentTarget).get("q") ?? "").trim());
          }}
        >
          <Field label="Caută după nume sau text alternativ">
            <input name="q" type="search" maxLength={100} className="admin-input" />
          </Field>
          <button className="admin-secondary-button">Caută</button>
          {isAdmin && (
            <Field label="Filtrează după tip">
              <select
                value={kind}
                onChange={(event) => setKind(event.target.value as typeof kind)}
                className="admin-input"
              >
                <option value="">Toate</option>
                <option value="image">Imagini</option>
                <option value="document">Documente</option>
              </select>
            </Field>
          )}
          <label className="flex items-center gap-2 py-2 text-sm">
            <input type="checkbox" checked={trash} onChange={(event) => setTrash(event.target.checked)} />
            Arată coșul
          </label>
        </form>

        <div className="mt-5 grid gap-3">
          {!media.data ? (
            media.status === "error" ? (
              <LoadError message={media.error?.message ?? ""} onRetry={media.refresh} />
            ) : (
              <AdminListSkeleton label="Se încarcă biblioteca..." />
            )
          ) : media.data.length === 0 ? (
            <p className="text-sm text-text-secondary">
              {trash ? "Coșul este gol." : "Nu există fișiere care să corespundă."}
            </p>
          ) : (
            media.data.map((asset) => (
              <MediaItem key={asset.id} asset={asset} isAdmin={isAdmin} busy={busy} run={run} />
            ))
          )}
        </div>
      </section>
    </div>
  );
}

function MediaItem({
  asset,
  isAdmin,
  busy,
  run,
}: {
  asset: MediaAsset;
  isAdmin: boolean;
  busy: boolean;
  run: (action: () => Promise<unknown>, success: string) => Promise<boolean>;
}) {
  const used = asset.used_by.length > 0;
  return (
    <article className="flex flex-wrap gap-4 border border-border-subtle p-3" aria-label={asset.original_name}>
      {asset.kind === "image" && <MediaThumbnail url={asset.url} widths={asset.widths} />}
      <div className="min-w-0 flex-1 text-sm">
        <h3 className="break-all font-semibold text-brand-navy">{asset.original_name}</h3>
        <p className="mt-1 text-xs text-text-secondary">
          {asset.kind === "image" ? "Imagine" : "Document"} · {formatSize(asset.size_bytes)}
          {asset.width && ` · ${asset.width}×${asset.height}`} · {formatDate(asset.created_at)}
        </p>
        <p className="mt-1 text-xs">
          {used
            ? `Folosit în: ${asset.used_by
                .map((item) => `${USAGE_LABELS[item.type]} „${item.title}”${item.published ? "" : " (nepublicat)"}`)
                .join(", ")}`
            : "Nefolosit"}
        </p>
        {asset.kind === "image" && (
          <p className="mt-1 text-xs text-text-secondary">
            {asset.is_decorative ? "Imagine decorativă" : `Text alternativ: ${asset.alt_text}`}
          </p>
        )}
        <div className="mt-2 flex flex-wrap items-start gap-4 text-xs">
          <a href={asset.url} target="_blank" rel="noreferrer" className="font-semibold text-brand-emerald underline">
            Deschide
          </a>
          {asset.can_manage && asset.deleted_at === null && (
            <>
              {asset.kind === "image" && (
                <details className="motion-disclosure">
                  <summary className="cursor-pointer font-semibold text-brand-emerald">
                    Editează textul alternativ
                  </summary>
                  <form
                    className="mt-2 grid gap-2"
                    onSubmit={(event) => {
                      event.preventDefault();
                      const values = new FormData(event.currentTarget);
                      void run(
                        () =>
                          updateMedia(asset.id, {
                            alt_text: String(values.get("alt_text") ?? ""),
                            is_decorative: values.get("is_decorative") === "on",
                          }),
                        "Textul alternativ a fost salvat.",
                      );
                    }}
                  >
                    <input
                      name="alt_text"
                      defaultValue={asset.alt_text ?? ""}
                      maxLength={300}
                      aria-label="Text alternativ nou"
                      className="admin-input"
                    />
                    <label className="flex items-center gap-2">
                      <input name="is_decorative" type="checkbox" defaultChecked={asset.is_decorative} />
                      Imagine decorativă
                    </label>
                    <button disabled={busy} className="admin-secondary-button w-fit">
                      Salvează
                    </button>
                  </form>
                </details>
              )}
              <button
                type="button"
                disabled={busy || used}
                title={used ? "Scoate mai întâi fișierul din conținutul care îl folosește." : undefined}
                onClick={() => {
                  if (window.confirm("Muți acest fișier în coș?")) {
                    void run(() => deleteMedia(asset.id), "Fișierul a fost mutat în coș.");
                  }
                }}
                className="font-semibold text-alert-red hover:underline disabled:opacity-50"
              >
                Șterge
              </button>
            </>
          )}
          {asset.can_manage && asset.deleted_at !== null && (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => void run(() => restoreMedia(asset.id), "Fișierul a fost restaurat.")}
                className="font-semibold text-brand-emerald hover:underline"
              >
                Restaurează
              </button>
              {isAdmin && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    if (window.confirm("Ștergi definitiv fișierul? Nu poate fi recuperat din aplicație.")) {
                      void run(() => purgeMedia(asset.id), "Fișierul a fost șters definitiv.");
                    }
                  }}
                  className="font-semibold text-alert-red hover:underline"
                >
                  Șterge definitiv
                </button>
              )}
            </>
          )}
        </div>
      </div>
    </article>
  );
}
