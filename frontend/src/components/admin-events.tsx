"use client";

import { ImageFields, PublishingChecklist } from "@/components/admin-media";
import { LoadError } from "@/components/load-error";
import { AdminListSkeleton } from "@/components/skeleton";
import {
  AdminNotice,
  changedUrl,
  formatDate,
  slugify,
  toLocalDateTime,
  useAdminAction,
  type EventInputStatus,
} from "@/components/admin-shared";
import { Field, SectionTitle } from "@/components/admin-ui";
import { EventQrCode } from "@/components/event-qr-code";
import { createEvent, deleteAdminEvent, getAdminEvents, updateAdminEvent } from "@/lib/api";
import { useResource } from "@/lib/use-resource";

export function AdminEvents({ isAdmin, siteUrl }: { isAdmin: boolean; siteUrl: string }) {
  const events = useResource(getAdminEvents);
  const { busy, error, notice, run } = useAdminAction(events.refresh);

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
                  title,
                  slug: slugify(title),
                  description: String(values.get("description") ?? "").trim(),
                  location: String(values.get("location") ?? "").trim() || null,
                  starts_at: String(values.get("starts_at") ?? ""),
                  ends_at: String(values.get("ends_at") ?? "") || null,
                  cover_image_url:
                    String(values.get("cover_image_url") ?? "").trim() || null,
                  cover_image_alt:
                    String(values.get("cover_image_alt") ?? "").trim() || null,
                  status: String(values.get("status") ?? "published") as EventInputStatus,
                }),
              "Evenimentul a fost adăugat și echipa a fost notificată.",
            );
            if (saved) form.reset();
          }}
        >
          <Field label="Titlul evenimentului">
            <input name="title" required maxLength={200} className="admin-input" />
          </Field>
          <Field label="Locație">
            <input name="location" maxLength={200} className="admin-input" />
          </Field>
          <Field label="Începe la">
            <input
              name="starts_at"
              type="datetime-local"
              required
              className="admin-input"
            />
          </Field>
          <Field label="Se încheie la (opțional)">
            <input
              name="ends_at"
              type="datetime-local"
              className="admin-input"
            />
          </Field>
          <ImageFields
            urlName="cover_image_url"
            altName="cover_image_alt"
            urlLabel="Link imagine (opțional)"
            httpsOnly
          />
          <Field label="Descriere" full>
            <textarea
              name="description"
              required
              rows={4}
              className="admin-input resize-y"
            />
          </Field>
          {isAdmin && (
            <Field label="Publicare">
              <select name="status" className="admin-input">
                <option value="published">Publicat</option>
                <option value="draft">Ciornă</option>
              </select>
            </Field>
          )}
          <div className="sm:col-span-2">
            <button disabled={busy} className="admin-primary-button">
              Adaugă eveniment
            </button>
          </div>
        </form>

        <div className="mt-8 grid gap-3">
          <h3 className="font-semibold text-brand-navy">Evenimente existente</h3>
          {!events.data ? (
            events.status === "error" ? (
              <LoadError message={events.error?.message ?? ""} onRetry={events.refresh} />
            ) : (
              <AdminListSkeleton label="Se încarcă evenimentele..." />
            )
          ) : events.data.length === 0 ? (
            <p className="text-sm text-text-secondary">Nu există evenimente publicate.</p>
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
                    {item.status ? ` · ${item.status}` : ""}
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
                {isAdmin && (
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
                      <option value="published">Publicat</option>
                      <option value="draft">Ciornă</option>
                      <option value="cancelled">Anulat</option>
                      <option value="archived">Arhivat</option>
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
                                title: String(values.get("title") ?? ""),
                                description: String(values.get("description") ?? ""),
                                location: String(values.get("location") ?? "") || null,
                                starts_at: String(values.get("starts_at") ?? ""),
                                ends_at: String(values.get("ends_at") ?? "") || null,
                                ...changedUrl(
                                  "cover_image_url",
                                  values.get("cover_image_url"),
                                  item.cover_image_url,
                                ),
                                cover_image_alt:
                                  String(values.get("cover_image_alt") ?? "") || null,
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
                        <Field label="Locație">
                          <input
                            name="location"
                            defaultValue={item.location ?? ""}
                            className="admin-input"
                          />
                        </Field>
                        <Field label="Începe la">
                          <input
                            name="starts_at"
                            type="datetime-local"
                            defaultValue={toLocalDateTime(item.starts_at)}
                            required
                            className="admin-input"
                          />
                        </Field>
                        <Field label="Se încheie la">
                          <input
                            name="ends_at"
                            type="datetime-local"
                            defaultValue={
                              item.ends_at
                                ? toLocalDateTime(item.ends_at)
                                : ""
                            }
                            className="admin-input"
                          />
                        </Field>
                        <ImageFields
                          urlName="cover_image_url"
                          altName="cover_image_alt"
                          urlLabel="Link imagine (opțional)"
                          url={item.cover_image_url}
                          alt={item.cover_image_alt}
                        />
                        <Field label="Descriere">
                          <textarea
                            name="description"
                            defaultValue={item.description}
                            rows={4}
                            required
                            className="admin-input resize-y"
                          />
                        </Field>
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
                )}
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
