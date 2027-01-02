"use client";

import { useState } from "react";

import { EventFields, readEventFields } from "@/components/admin-event-fields";
import { PublishingChecklist } from "@/components/admin-media";
import { LoadError } from "@/components/load-error";
import { AdminListSkeleton } from "@/components/skeleton";
import {
  AdminNotice,
  changedUrl,
  formatDate,
  slugify,
  useAdminAction,
  type EventInputStatus,
} from "@/components/admin-shared";
import { Field, SectionTitle } from "@/components/admin-ui";
import { EventQrCode } from "@/components/event-qr-code";
import { createEvent, deleteAdminEvent, getAdminEvents, updateAdminEvent } from "@/lib/admin-api";
import { useResource } from "@/lib/use-resource";

const STATUS_LABELS: Record<EventInputStatus, string> = {
  published: "Publicat",
  draft: "Ciornă",
  // Both cancel the event; only this one keeps its public page.
  cancelled: "Anulat (vizibil public)",
  archived: "Anulat",
};

/**
 * Every staff member changes and deletes events. Creating them, and uploading
 * their pictures, is for the roles named by `canCreate`.
 */
export function AdminEvents({ canCreate, siteUrl }: { canCreate: boolean; siteUrl: string }) {
  const events = useResource(getAdminEvents);
  const { busy, error, notice, run } = useAdminAction(events.refresh);
  // A new key empties the optional fields, including the state they keep.
  const [created, setCreated] = useState(0);

  return (
    <div className="space-y-8">
      <AdminNotice
        error={error || (events.data ? events.error?.message : "")}
        notice={notice}
      />
      <section
        id="evenimente"
        className="admin-panel scroll-mt-6 p-5 sm:p-7"
      >
        <SectionTitle eyebrow="Calendar CȘE" title="Evenimente" />
        <PublishingChecklist />
        {canCreate && (
          <form
            className="mt-5 grid gap-4 sm:grid-cols-2"
            onSubmit={async (event) => {
              event.preventDefault();
              const form = event.currentTarget;
              const values = new FormData(form);
              const title = String(values.get("title") ?? "").trim();
              const saved = await run(
                () =>
                  createEvent({
                    ...readEventFields(values),
                    title,
                    slug: slugify(title),
                    cover_image_url:
                      String(values.get("cover_image_url") ?? "").trim() || null,
                    status: String(values.get("status") ?? "published") as EventInputStatus,
                  }),
                "Evenimentul a fost adăugat și echipa a fost notificată.",
              );
              if (saved) {
                form.reset();
                setCreated((count) => count + 1);
              }
            }}
          >
            <Field label="Titlul evenimentului">
              <input name="title" required maxLength={200} className="admin-input" />
            </Field>
            <EventFields key={created} />
            <Field label="Publicare">
              <select name="status" className="admin-input">
                <option value="published">Publicat</option>
                <option value="draft">Ciornă</option>
              </select>
            </Field>
            <div className="sm:col-span-2">
              <button disabled={busy} className="admin-primary-button">
                Adaugă eveniment
              </button>
            </div>
          </form>
        )}

        <div className="mt-8 grid gap-3">
          <h3 className="font-semibold text-brand-navy">Evenimente existente</h3>
          {!events.data ? (
            events.status === "error" ? (
              <LoadError message={events.error?.message ?? ""} onRetry={events.refresh} />
            ) : (
              <AdminListSkeleton label="Se încarcă evenimentele..." />
            )
          ) : events.data.length === 0 ? (
            <p className="text-sm text-text-secondary">Nu există evenimente.</p>
          ) : (
            events.data.map((item) => (
              <div
                key={item.id}
                className="flex flex-wrap items-center justify-between gap-3 border border-border-subtle px-4 py-3"
              >
                <div>
                  <p className="font-semibold text-brand-navy">{item.title}</p>
                  <p className="mt-1 text-xs text-text-secondary">
                    {formatDate(item.starts_at)}
                    {item.status ? ` · ${STATUS_LABELS[item.status as EventInputStatus]}` : ""}
                  </p>
                </div>
                {/* Only a published event has a public page to point to. */}
                {item.status === "published" && (
                  <EventQrCode
                    url={new URL(`/evenimente/${item.slug}`, siteUrl).toString()}
                    title={item.title}
                    slug={item.slug}
                  />
                )}
                <div className="flex items-center gap-3">
                  <label className="sr-only" htmlFor={`event-${item.id}`}>
                    Statusul evenimentului
                  </label>
                  <select
                    id={`event-${item.id}`}
                    value={item.status ?? "published"}
                    disabled={busy}
                    onChange={(event) =>
                      void run(
                        () =>
                          updateAdminEvent(item.id, {
                            status: event.target.value as EventInputStatus,
                          }),
                        "Statusul evenimentului a fost schimbat.",
                      )
                    }
                    className="border border-border-subtle bg-bg-surface px-2 py-2 text-sm"
                  >
                    {Object.entries(STATUS_LABELS).map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                  <details className="motion-disclosure relative text-xs open:z-20">
                    <summary className="cursor-pointer font-semibold text-brand-emerald">
                      Editează
                    </summary>
                    <form
                      className="absolute right-0 z-10 mt-2 grid max-h-[75vh] w-[min(90vw,32rem)] gap-3 overflow-y-auto border border-border-subtle bg-bg-surface p-4 text-left shadow-lg"
                      onSubmit={async (event) => {
                        event.preventDefault();
                        const values = new FormData(event.currentTarget);
                        await run(
                          () =>
                            updateAdminEvent(item.id, {
                              ...readEventFields(values),
                              title: String(values.get("title") ?? ""),
                              ...changedUrl(
                                "cover_image_url",
                                values.get("cover_image_url"),
                                item.cover_image_url,
                              ),
                              rescheduled: values.get("rescheduled") === "on",
                              change_note: String(values.get("change_note") ?? "") || null,
                            }),
                          "Evenimentul a fost actualizat.",
                        );
                      }}
                    >
                      <Field label="Titlu">
                        <input
                          name="title"
                          defaultValue={item.title}
                          required
                          className="admin-input"
                        />
                      </Field>
                      <label className="flex items-center gap-2 text-sm font-medium">
                        <input
                          name="rescheduled"
                          type="checkbox"
                          defaultChecked={item.rescheduled}
                        />
                        Reprogramat (afișează un anunț public)
                      </label>
                      <Field label="Explicație publică pentru anulare sau reprogramare">
                        <textarea
                          name="change_note"
                          defaultValue={item.change_note ?? ""}
                          maxLength={500}
                          rows={2}
                          className="admin-input resize-y"
                        />
                      </Field>
                      <EventFields event={item} canUpload={canCreate} />
                      <button disabled={busy} className="admin-secondary-button w-fit">
                        Salvează
                      </button>
                    </form>
                  </details>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      if (window.confirm("Ștergi acest eveniment?")) {
                        void run(
                          () => deleteAdminEvent(item.id),
                          "Evenimentul a fost șters.",
                        );
                      }
                    }}
                    className="text-sm font-semibold text-alert-red hover:underline disabled:opacity-50"
                  >
                    Șterge
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
