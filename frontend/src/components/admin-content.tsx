"use client";

import { useState } from "react";

import { LoadError } from "@/components/load-error";
import { ImageFields, PublishingChecklist } from "@/components/admin-media";
import { AdminFormSkeleton } from "@/components/skeleton";
import {
  AdminNotice,
  changedUrl,
  formatDate,
  localDateTimeToUtc,
  slugify,
  toLocalDateTime,
  useAdminAction,
} from "@/components/admin-shared";
import { Field, SectionTitle } from "@/components/admin-ui";
import { MediaField } from "@/components/media-field";
import {
  createDocument,
  createPoll,
  createPost,
  deleteAdminDocument,
  deleteAdminPoll,
  deleteAdminPost,
  getAdminDocuments,
  getAdminPolls,
  getAdminPosts,
  updateAdminDocument,
  updateAdminPoll,
  updateAdminPost,
  type AdminDocument,
  type AdminPoll,
  type Post,
} from "@/lib/api";
import { useResource } from "@/lib/use-resource";

// Only the administrator manages articles and documents, so others skip them.
const loadNoPosts = async (): Promise<Post[]> => [];
const loadNoDocuments = async (): Promise<AdminDocument[]> => [];

export function AdminContent({ isAdmin }: { isAdmin: boolean }) {
  const posts = useResource(isAdmin ? getAdminPosts : loadNoPosts);
  const documents = useResource(isAdmin ? getAdminDocuments : loadNoDocuments);
  const polls = useResource(getAdminPolls, 5000);
  const resources = [posts, documents, polls];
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
        <SectionTitle title={isAdmin ? "Conținut site" : "Sondaje"} />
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
      <AdminContentSection
        busy={busy}
        posts={posts.data ?? []}
        documents={documents.data ?? []}
        polls={polls.data ?? []}
        isAdmin={isAdmin}
        onAction={run}
      />
    </div>
  );
}

function AdminContentSection({
  busy,
  posts,
  documents,
  polls,
  isAdmin,
  onAction,
}: {
  busy: boolean;
  posts: Post[];
  documents: AdminDocument[];
  polls: AdminPoll[];
  isAdmin: boolean;
  onAction: (action: () => Promise<unknown>, success: string) => Promise<boolean>;
}) {
  return (
    <section
      id="continut"
      className="admin-panel scroll-mt-6 p-5 sm:p-7"
    >
      <SectionTitle
        eyebrow={isAdmin ? "Administrator" : "Biroul Executiv"}
        title={isAdmin ? "Conținut site" : "Sondaje"}
        count={
          !isAdmin
            ? polls.filter((poll) => poll.status === "open").length
            : undefined
        }
      />
      {isAdmin && <PublishingChecklist />}
      <div className="mt-6 grid gap-8">
        {isAdmin && (
          <>
        <div>
          <h3 className="font-semibold text-brand-navy">Noutăți și rezultate</h3>
          <form
            className="mt-4 grid gap-3"
            onSubmit={async (event) => {
              event.preventDefault();
              const form = event.currentTarget;
              const values = new FormData(form);
              const title = String(values.get("title") ?? "").trim();
              const saved = await onAction(
                () =>
                  createPost({
                    title,
                    slug: slugify(title),
                    excerpt: String(values.get("excerpt") ?? "").trim() || null,
                    content: String(values.get("content") ?? "").trim(),
                    cover_image_url:
                      String(values.get("cover_image_url") ?? "").trim() ||
                      null,
                    cover_image_alt:
                      String(values.get("cover_image_alt") ?? "").trim() ||
                      null,
                    post_type: String(
                      values.get("post_type") ?? "news",
                    ) as Post["post_type"],
                    status: String(values.get("status") ?? "draft") as Post["status"],
                    published_at:
                      values.get("status") === "published"
                        ? new Date().toISOString()
                        : null,
                  }),
                values.get("post_type") === "impact"
                  ? "Rezultatul a fost salvat."
                  : "Articolul a fost salvat.",
              );
              if (saved) form.reset();
            }}
          >
            <Field label="Titlu">
              <input name="title" required maxLength={200} className="admin-input" />
            </Field>
            <Field label="Rezumat (opțional)">
              <input name="excerpt" maxLength={500} className="admin-input" />
            </Field>
            <ImageFields
              urlName="cover_image_url"
              altName="cover_image_alt"
              urlLabel="Link imagine (opțional)"
              httpsOnly
            />
            <Field label="Conținut">
              <textarea name="content" required rows={4} className="admin-input resize-y" />
            </Field>
            <Field label="Tip conținut">
              <select name="post_type" className="admin-input">
                <option value="news">Noutate</option>
                <option value="impact">Rezultat CȘE</option>
              </select>
            </Field>
            <Field label="Publicare">
              <select name="status" className="admin-input">
                <option value="draft">Ciornă</option>
                <option value="published">Publicat</option>
              </select>
            </Field>
            <button disabled={busy} className="admin-primary-button w-fit">
              Salvează conținutul
            </button>
          </form>
          <div className="mt-4 grid gap-2">
            {posts.map((post) => (
              <div
                key={post.id}
                className="flex flex-wrap items-center justify-between gap-2 border border-border-subtle px-3 py-2"
              >
                <span className="text-sm font-medium">{post.title}</span>
                <span className="text-xs text-brand-emerald">
                  {post.post_type === "impact" ? "Rezultat" : "Noutate"}
                </span>
                {post.status && (
                  <span className="text-xs text-text-secondary">{post.status}</span>
                )}
                <details className="motion-disclosure text-xs">
                  <summary className="cursor-pointer font-semibold text-brand-emerald">
                    Editează
                  </summary>
                  <form
                    className="mt-3 grid min-w-64 gap-3 sm:min-w-96"
                    onSubmit={async (event) => {
                      event.preventDefault();
                      const form = event.currentTarget;
                      const values = new FormData(form);
                      const status = String(
                        values.get("status") ?? "draft",
                      ) as Post["status"];
                      await onAction(
                        () =>
                          updateAdminPost(post.id, {
                            title: String(values.get("title") ?? ""),
                            excerpt: String(values.get("excerpt") ?? "") || null,
                            content: String(values.get("content") ?? ""),
                            ...changedUrl(
                              "cover_image_url",
                              values.get("cover_image_url"),
                              post.cover_image_url,
                            ),
                            cover_image_alt:
                              String(values.get("cover_image_alt") ?? "") ||
                              null,
                            post_type: String(
                              values.get("post_type") ?? "news",
                            ) as Post["post_type"],
                            status,
                            published_at:
                              status === "published"
                                ? post.published_at ?? new Date().toISOString()
                                : post.published_at,
                          }),
                        "Articolul a fost actualizat.",
                      );
                    }}
                  >
                    <input
                      name="title"
                      defaultValue={post.title}
                      required
                      className="admin-input"
                    />
                    <input
                      name="excerpt"
                      defaultValue={post.excerpt ?? ""}
                      className="admin-input"
                    />
                    <ImageFields
                      urlName="cover_image_url"
                      altName="cover_image_alt"
                      urlLabel="Link imagine (opțional)"
                      url={post.cover_image_url}
                      alt={post.cover_image_alt}
                    />
                    <textarea
                      name="content"
                      defaultValue={post.content ?? ""}
                      required
                      rows={4}
                      className="admin-input resize-y"
                    />
                    <select
                      name="post_type"
                      defaultValue={post.post_type}
                      className="admin-input"
                    >
                      <option value="news">Noutate</option>
                      <option value="impact">Rezultat CȘE</option>
                    </select>
                    <select
                      name="status"
                      defaultValue={post.status ?? "draft"}
                      className="admin-input"
                    >
                      <option value="draft">Ciornă</option>
                      <option value="published">Publicat</option>
                      <option value="archived">Arhivat</option>
                    </select>
                    <button disabled={busy} className="admin-secondary-button w-fit">
                      Salvează modificările
                    </button>
                  </form>
                </details>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    if (window.confirm("Ștergi acest articol?")) {
                      void onAction(
                        () => deleteAdminPost(post.id),
                        "Articolul a fost șters.",
                      );
                    }
                  }}
                  className="text-xs font-semibold text-alert-red hover:underline"
                >
                  Șterge
                </button>
              </div>
            ))}
          </div>
        </div>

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

          </>
        )}
        <div className="border-t border-border-subtle pt-6">
          <h3 className="font-semibold text-brand-navy">Sondaje</h3>
          <p className="mt-2 text-sm text-text-secondary">
            Rezultatele se actualizează automat la fiecare 5 secunde.
          </p>
          {polls.length === 0 ? (
            <p className="mt-4 text-sm text-text-secondary">
              Nu există sondaje încă.
            </p>
          ) : (
            <div className="mt-4 grid gap-3">
              {polls.map((poll) => {
                const totalVotes = poll.options.reduce(
                  (sum, option) => sum + option.vote_count,
                  0,
                );
                return (
                  <article
                    key={poll.id}
                    className="border border-border-subtle px-3 py-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="font-semibold text-brand-navy">
                        {poll.question}
                      </h4>
                      <span className="text-xs text-text-secondary">
                        {poll.status}
                      </span>
                    </div>
                    {poll.description && (
                      <p className="mt-1 text-sm text-text-secondary">
                        {poll.description}
                      </p>
                    )}
                    {poll.closes_at && (
                      <p className="mt-2 text-xs text-text-secondary">
                        Se închide la: {formatDate(poll.closes_at)}
                      </p>
                    )}
                    <ul className="mt-3 grid gap-2">
                      {poll.options.map((option) => {
                        const percentage =
                          totalVotes === 0
                            ? 0
                            : Math.round((option.vote_count / totalVotes) * 100);
                        return (
                          <li key={option.id} className="text-sm">
                            <div className="flex justify-between gap-3">
                              <span>{option.text}</span>
                              <span className="font-semibold">
                                {option.vote_count} ({percentage}%)
                              </span>
                            </div>
                            <div className="mt-1 h-2 bg-bg-page">
                              <div
                                className="poll-bar h-full bg-brand-navy"
                                style={{ transform: `scaleX(${percentage / 100})` }}
                              />
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                    <p className="mt-2 text-xs text-text-secondary">
                      Total voturi: {totalVotes}
                    </p>
                  </article>
                );
              })}
            </div>
          )}
          <form
            className="mt-4 grid gap-3"
            onSubmit={async (event) => {
              event.preventDefault();
              const form = event.currentTarget;
              const values = new FormData(form);
              const saved = await onAction(
                () =>
                  createPoll({
                    question: String(values.get("question") ?? "").trim(),
                    description:
                      String(values.get("description") ?? "").trim() || null,
                    options: String(values.get("options") ?? "")
                      .split("\n")
                      .map((text) => text.trim())
                      .filter(Boolean)
                      .map((text) => ({ text })),
                    status: values.get("is_open") === "on" ? "open" : "draft",
                    opens_at: localDateTimeToUtc(
                      String(values.get("opens_at") ?? ""),
                    ),
                    closes_at: localDateTimeToUtc(
                      String(values.get("closes_at") ?? ""),
                    ),
                  }),
                "Sondajul a fost creat.",
              );
              if (saved) form.reset();
            }}
          >
            <Field label="Întrebare">
              <input name="question" required maxLength={300} className="admin-input" />
            </Field>
            <Field label="Descriere (opțional)">
              <textarea name="description" rows={2} className="admin-input resize-y" />
            </Field>
            <Field label="Opțiuni (una pe rând, minimum două)">
              <textarea name="options" required rows={4} className="admin-input resize-y" />
            </Field>
            <Field label="Deschide la (opțional)">
              <input name="opens_at" type="datetime-local" className="admin-input" />
            </Field>
            <Field label="Data și ora închiderii (opțional)">
              <input name="closes_at" type="datetime-local" className="admin-input" />
            </Field>
            <p className="text-xs text-text-secondary">
              După această oră, sondajul nu va mai accepta voturi. Dacă lași
              câmpul necompletat, închiderea trebuie făcută manual.
            </p>
            <label className="flex items-center gap-2 text-sm">
              <input name="is_open" type="checkbox" />
              Deschide sondajul imediat
            </label>
            <button disabled={busy} className="admin-primary-button w-fit">
              Creează sondajul
            </button>
          </form>
          <div className="mt-4 grid gap-2">
            {isAdmin && polls.map((poll) => (
              <details
                key={poll.id}
                className="motion-disclosure border border-border-subtle px-3 py-3"
              >
                <summary className="cursor-pointer text-sm font-semibold text-brand-navy">
                  {poll.question} · {poll.status}
                </summary>
                <form
                  className="mt-3 grid gap-3"
                  onSubmit={async (event) => {
                    event.preventDefault();
                    const values = new FormData(event.currentTarget);
                    await onAction(
                      () =>
                        updateAdminPoll(poll.id, {
                          question: String(values.get("question") ?? ""),
                          description:
                            String(values.get("description") ?? "") || null,
                          status: String(values.get("status") ?? "draft") as AdminPoll["status"],
                          opens_at: localDateTimeToUtc(
                            String(values.get("opens_at") ?? ""),
                          ),
                          closes_at: localDateTimeToUtc(
                            String(values.get("closes_at") ?? ""),
                          ),
                        }),
                      "Sondajul a fost actualizat.",
                    );
                  }}
                >
                  <Field label="Întrebare">
                    <input
                      name="question"
                      defaultValue={poll.question}
                      required
                      className="admin-input"
                    />
                  </Field>
                  <Field label="Descriere">
                    <textarea
                      name="description"
                      defaultValue={poll.description ?? ""}
                      rows={2}
                      className="admin-input resize-y"
                    />
                  </Field>
                  <Field label="Status">
                    <select
                      name="status"
                      defaultValue={poll.status}
                      className="admin-input"
                    >
                      <option value="draft">Ciornă</option>
                      <option value="open">Deschis</option>
                      <option value="closed">Închis</option>
                      <option value="archived">Arhivat</option>
                    </select>
                  </Field>
                  <Field label="Deschide la (opțional)">
                    <input
                      name="opens_at"
                      type="datetime-local"
                      defaultValue={toLocalDateTime(poll.opens_at ?? "")}
                      className="admin-input"
                    />
                  </Field>
                  <Field label="Data și ora închiderii (opțional)">
                    <input
                      name="closes_at"
                      type="datetime-local"
                      defaultValue={toLocalDateTime(poll.closes_at ?? "")}
                      className="admin-input"
                    />
                  </Field>
                  <p className="text-xs text-text-secondary">
                    Opțiuni și voturi:{" "}
                    {poll.options
                      .map((option) => `${option.text} (${option.vote_count})`)
                      .join(" · ")}
                  </p>
                  <button disabled={busy} className="admin-secondary-button w-fit">
                    Salvează sondajul
                  </button>
                </form>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    if (window.confirm("Ștergi acest sondaj și voturile asociate?")) {
                      void onAction(
                        () => deleteAdminPoll(poll.id),
                        "Sondajul a fost șters.",
                      );
                    }
                  }}
                  className="mt-3 text-xs font-semibold text-alert-red hover:underline"
                >
                  Șterge sondajul
                </button>
              </details>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
