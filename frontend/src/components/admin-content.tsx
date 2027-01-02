"use client";

import { memo, useState } from "react";

import { AdminPosts } from "@/components/admin-posts";
import { LoadError } from "@/components/load-error";
import { PublishingChecklist } from "@/components/admin-media";
import { AdminFormSkeleton } from "@/components/skeleton";
import {
  AdminNotice,
  formatDate,
  localDateTimeToUtc,
  toLocalDateTime,
  useAdminAction,
} from "@/components/admin-shared";
import { Field, SectionTitle } from "@/components/admin-ui";
import { MediaField } from "@/components/media-field";
import {
  createDocument,
  deleteAdminDocument,
  getAdminDocuments,
  getAdminPosts,
  updateAdminDocument,
} from "@/lib/admin-api";
import type { AdminDocument, Post } from "@/lib/api";
import { useResource } from "@/lib/use-resource";

// One empty list each, so the memoised forms see no change.
const NO_POSTS: Post[] = [];
const NO_DOCUMENTS: AdminDocument[] = [];

/** Articles and documents, which only the administrator manages. */
export function AdminContent() {
  const posts = useResource(getAdminPosts);
  const documents = useResource(getAdminDocuments);
  const resources = [posts, documents];
  const { busy, error, notice, run } = useAdminAction(() =>
    Promise.all(resources.map((resource) => resource.refresh())),
  );
  // Once the forms are on screen they stay, so typed text is never lost.
  const [shown, setShown] = useState(false);
  const settled = resources.every((resource) => resource.status !== "loading");
  const anyData = resources.some((resource) => resource.data !== null);
  if (!shown && settled && anyData) setShown(true);
  const loadError = resources.find((resource) => resource.error)?.error?.message;

  if (!shown) {
    return (
      <section id="continut" className="admin-panel scroll-mt-6 p-5 sm:p-7">
        <SectionTitle title="Conținut site" />
        {settled && loadError ? (
          <LoadError
            message={loadError}
            onRetry={() => resources.forEach((resource) => void resource.refresh())}
          />
        ) : (
          <AdminFormSkeleton label="Se încarcă conținutul..." />
        )}
      </section>
    );
  }

  return (
    <div className="space-y-8">
      <AdminNotice error={error || loadError} notice={notice} />
      <section id="continut" className="admin-panel scroll-mt-6 p-5 sm:p-7">
        <SectionTitle eyebrow="Administrator" title="Conținut site" />
        <PublishingChecklist />
        <div className="mt-6 grid gap-8">
          <AdminPosts busy={busy} posts={posts.data ?? NO_POSTS} onAction={run} />
          <AdminDocuments
            busy={busy}
            documents={documents.data ?? NO_DOCUMENTS}
            onAction={run}
          />
        </div>
      </section>
    </div>
  );
}

type OnAction = (action: () => Promise<unknown>, success: string) => Promise<boolean>;

// Memoised: typing or saving elsewhere in the section must not render every form.
const AdminDocuments = memo(function AdminDocuments({
  busy,
  documents,
  onAction,
}: {
  busy: boolean;
  documents: AdminDocument[];
  onAction: OnAction;
}) {
  return (
    <div className="border-t border-border-subtle pt-6">
      <h3 className="font-semibold text-brand-navy">Documente</h3>
      <form
        className="mt-4 grid gap-3 sm:grid-cols-2"
        onSubmit={async (event) => {
          event.preventDefault();
          const form = event.currentTarget;
          const values = new FormData(form);
          const fileUrl = String(values.get("file_url") ?? "").trim();
          const saved = await onAction(
            () =>
              createDocument({
                title: String(values.get("title") ?? "").trim(),
                category: String(values.get("category") ?? "").trim(),
                file_url: fileUrl,
                file_name: String(values.get("file_name") ?? "") || null,
                description: String(values.get("description") ?? "").trim() || null,
                is_public: values.get("is_public") === "on",
              }),
            "Documentul a fost adăugat.",
          );
          if (saved) form.reset();
        }}
      >
        <Field label="Titlu">
          <input name="title" required maxLength={200} className="admin-input" />
        </Field>
        <Field label="Categorie">
          <input name="category" required maxLength={100} className="admin-input" />
        </Field>
        <MediaField
          name="file_url"
          label="Link fișier"
          kind="document"
          fileNameField="file_name"
          httpsOnly
          required
          full
        />
        <Field label="Descriere" full>
          <textarea name="description" rows={2} className="admin-input resize-y" />
        </Field>
        <label className="flex items-center gap-2 text-sm sm:col-span-2">
          <input name="is_public" type="checkbox" defaultChecked />
          Document public
        </label>
        <button disabled={busy} className="admin-primary-button w-fit">
          Adaugă document
        </button>
      </form>
      <div className="mt-4 grid gap-2">
        {documents.map((document) => (
          <details
            key={document.id}
            className="motion-disclosure border border-border-subtle px-3 py-3"
          >
            <summary className="cursor-pointer text-sm font-semibold text-brand-navy">
              {document.title} · {document.is_public ? "public" : "privat"}
            </summary>
            <form
              className="mt-3 grid gap-3"
              onSubmit={async (event) => {
                event.preventDefault();
                const values = new FormData(event.currentTarget);
                const fileUrl = String(values.get("file_url") ?? "").trim();
                await onAction(
                  () =>
                    updateAdminDocument(document.id, {
                      title: String(values.get("title") ?? ""),
                      category: String(values.get("category") ?? ""),
                      ...(fileUrl !== document.file_url
                        ? {
                            file_url: fileUrl,
                            file_name: String(values.get("file_name") ?? "") || null,
                          }
                        : {}),
                      description: String(values.get("description") ?? "") || null,
                      is_public: values.get("is_public") === "on",
                    }),
                  "Documentul a fost actualizat.",
                );
              }}
            >
              <Field label="Titlu">
                <input
                  name="title"
                  defaultValue={document.title}
                  required
                  className="admin-input"
                />
              </Field>
              <Field label="Categorie">
                <input
                  name="category"
                  defaultValue={document.category}
                  required
                  className="admin-input"
                />
              </Field>
              <MediaField
                name="file_url"
                label="Link fișier"
                kind="document"
                defaultValue={document.file_url}
                fileNameField="file_name"
                defaultFileName={document.file_name}
                required
              />
              <Field label="Descriere">
                <textarea
                  name="description"
                  defaultValue={document.description ?? ""}
                  rows={2}
                  className="admin-input resize-y"
                />
              </Field>
              <label className="flex items-center gap-2 text-sm">
                <input
                  name="is_public"
                  type="checkbox"
                  defaultChecked={document.is_public}
                />
                Document public
              </label>
              <button disabled={busy} className="admin-secondary-button w-fit">
                Salvează documentul
              </button>
            </form>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                if (window.confirm("Ștergi acest document?")) {
                  void onAction(
                    () => deleteAdminDocument(document.id),
                    "Documentul a fost șters.",
                  );
                }
              }}
              className="mt-3 text-xs font-semibold text-alert-red hover:underline"
            >
              Șterge documentul
            </button>
          </details>
        ))}
      </div>
    </div>
  );
});
