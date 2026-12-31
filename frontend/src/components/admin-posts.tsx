"use client";

import { memo, useState } from "react";

import { ImageFields } from "@/components/admin-media";
import { changedUrl, localDateTimeToUtc, slugify, toLocalDateTime } from "@/components/admin-shared";
import { Field } from "@/components/admin-ui";
import { PostArticle } from "@/components/post-article";
import { PostCard } from "@/components/post-card";
import { createPost, deleteAdminPost, updateAdminPost } from "@/lib/admin-api";
import type { Post, PostInput } from "@/lib/api";
import { CATEGORY_LABELS, MAX_TAGS, TAG_LABELS, isPinned } from "@/lib/posts";

const STATUS_LABELS: Record<Post["status"], string> = {
  draft: "Ciornă",
  published: "Publicat",
  archived: "Arhivat",
};

type OnAction = (action: () => Promise<unknown>, success: string) => Promise<boolean>;

/** What the form holds now, apart from the slug, which never changes. */
function readForm(form: HTMLFormElement, post?: Post): Omit<PostInput, "slug"> {
  const values = new FormData(form);
  const text = (name: string) => String(values.get(name) ?? "").trim();
  const status = text("status") as Post["status"];
  return {
    title: text("title"),
    excerpt: text("excerpt") || null,
    content: text("content"),
    cover_image_url: text("cover_image_url") || null,
    cover_image_alt: text("cover_image_alt") || null,
    post_type: text("post_type") as Post["post_type"],
    status,
    published_at:
      status === "published"
        ? (post?.published_at ?? new Date().toISOString())
        : (post?.published_at ?? null),
    category: text("category") as Post["category"],
    tags: values.getAll("tags") as Post["tags"],
    is_pinned: values.get("is_pinned") === "on",
    expires_at: localDateTimeToUtc(text("expires_at")),
  };
}

function previewPost(form: HTMLFormElement, post?: Post): Post {
  const input = readForm(form, post);
  const now = new Date();
  const image = input.cover_image_url;
  return {
    ...input,
    id: post?.id ?? 0,
    excerpt: input.excerpt ?? null,
    slug: post?.slug ?? (slugify(input.title) || "previzualizare"),
    title: input.title || "Titlul articolului",
    // A half-typed address would break the image component.
    cover_image_url: image && /^https?:\/\/[^\s/]+\/\S+$/.test(image) ? image : null,
    published_at: input.published_at ?? now.toISOString(),
    created_at: post?.created_at ?? now.toISOString(),
    updated_at: now.toISOString(),
    content_updated_at: post?.content_updated_at ?? null,
    expires_at: input.expires_at,
    is_expired: input.expires_at !== null && new Date(input.expires_at) <= now,
  };
}

/** The public components themselves, so the preview cannot drift from the site. */
function Preview({ post }: { post: Post }) {
  const results = post.post_type === "impact";
  return (
    <section
      aria-label="Previzualizare"
      className="grid gap-5 border border-dashed border-border-subtle bg-bg-page p-4"
      onClickCapture={(event) => event.preventDefault()}
    >
      <p className="text-xs font-semibold text-text-secondary">
        Card pe pagina principală și în arhivă
      </p>
      <div className="max-w-sm">
        <PostCard post={{ ...post, summary: post.excerpt || post.content }} />
      </div>
      <p className="text-xs font-semibold text-text-secondary">Pagina articolului</p>
      <div className="bg-bg-surface">
        <PostArticle
          preview
          post={post}
          backHref={results ? "/rezultate" : "/noutati"}
          backLabel="Înapoi"
          sectionLabel={results ? "Rezultate" : "Noutăți"}
          footerLabel=""
        />
      </div>
    </section>
  );
}

function PostForm({
  post,
  busy,
  submitLabel,
  submitClass,
  onSubmit,
}: {
  post?: Post;
  busy: boolean;
  submitLabel: string;
  submitClass: string;
  onSubmit: (input: Omit<PostInput, "slug">) => Promise<boolean>;
}) {
  const [preview, setPreview] = useState<Post | null>(null);
  const [category, setCategory] = useState<Post["category"]>(post?.category ?? "general");

  return (
    <form
      className="mt-4 grid min-w-0 gap-3 sm:min-w-96"
      onChange={(event) => {
        if (preview) setPreview(previewPost(event.currentTarget, post));
      }}
      onReset={() => {
        setPreview(null);
        setCategory(post?.category ?? "general");
      }}
      onSubmit={async (event) => {
        event.preventDefault();
        const form = event.currentTarget;
        const saved = await onSubmit(readForm(form, post));
        if (saved && !post) form.reset();
      }}
    >
      <Field label="Titlu">
        <input name="title" defaultValue={post?.title} required maxLength={200} className="admin-input" />
      </Field>
      <Field label="Rezumat (opțional)">
        <input name="excerpt" defaultValue={post?.excerpt ?? ""} maxLength={500} className="admin-input" />
      </Field>
      <ImageFields
        urlName="cover_image_url"
        altName="cover_image_alt"
        urlLabel="Link imagine (opțional)"
        url={post?.cover_image_url}
        alt={post?.cover_image_alt}
        httpsOnly={!post}
      />
      <Field label="Conținut">
        <textarea name="content" defaultValue={post?.content} required rows={4} className="admin-input resize-y" />
      </Field>
      <Field label="Tip conținut">
        <select name="post_type" defaultValue={post?.post_type ?? "news"} className="admin-input">
          <option value="news">Noutate</option>
          <option value="impact">Rezultat CȘE</option>
        </select>
      </Field>
      <Field label="Categorie">
        <select
          name="category"
          defaultValue={post?.category ?? "general"}
          onChange={(event) => setCategory(event.target.value as Post["category"])}
          className="admin-input"
        >
          {Object.entries(CATEGORY_LABELS).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
      </Field>
      {category === "important" && (
        <p className="text-xs text-text-secondary">
          Un anunț important spune ce au de făcut elevii, până când și unde găsesc sursa oficială sau
          persoana de contact. Nu folosi categoria pentru noutăți obișnuite.
        </p>
      )}
      <fieldset className="grid gap-2 text-sm">
        <legend className="mb-1 font-medium">Etichete (cel mult {MAX_TAGS})</legend>
        <div className="flex flex-wrap gap-x-4 gap-y-2">
          {Object.entries(TAG_LABELS).map(([value, label]) => (
            <label key={value} className="flex items-center gap-1.5">
              <input
                type="checkbox"
                name="tags"
                value={value}
                defaultChecked={post?.tags?.some((tag) => tag === value)}
                onChange={(event) => {
                  const chosen = event.target.form?.querySelectorAll('input[name="tags"]:checked');
                  if (chosen && chosen.length > MAX_TAGS) event.target.checked = false;
                }}
              />
              {label}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="flex items-center gap-2 text-sm font-medium">
        <input type="checkbox" name="is_pinned" defaultChecked={post?.is_pinned} />
        Fixează în partea de sus (cel mult 2 în fiecare secțiune)
      </label>
      <Field label="Expiră la (opțional)">
        <input
          name="expires_at"
          type="datetime-local"
          defaultValue={toLocalDateTime(post?.expires_at ?? "")}
          className="admin-input"
        />
      </Field>
      <p className="text-xs text-text-secondary">
        După această dată, articolul nu mai este fixat și nu mai apare pe pagina principală. Rămâne în
        arhivă, marcat „Expirat”.
      </p>
      <Field label="Publicare">
        <select name="status" defaultValue={post?.status ?? "draft"} className="admin-input">
          <option value="draft">Ciornă</option>
          <option value="published">Publicat</option>
          {post && <option value="archived">Arhivat</option>}
        </select>
      </Field>
      <div className="flex flex-wrap gap-3">
        <button disabled={busy} className={`${submitClass} w-fit`}>
          {submitLabel}
        </button>
        <button
          type="button"
          aria-expanded={preview !== null}
          onClick={(event) => {
            const form = event.currentTarget.form;
            if (form) setPreview(preview ? null : previewPost(form, post));
          }}
          className="admin-secondary-button w-fit"
        >
          {preview ? "Ascunde previzualizarea" : "Previzualizează"}
        </button>
      </div>
      {preview && <Preview post={preview} />}
    </form>
  );
}

export const AdminPosts = memo(function AdminPosts({
  busy,
  posts,
  onAction,
}: {
  busy: boolean;
  posts: Post[];
  onAction: OnAction;
}) {
  return (
    <div>
      <h3 className="font-semibold text-brand-navy">Noutăți și rezultate</h3>
      <PostForm
        busy={busy}
        submitLabel="Salvează conținutul"
        submitClass="admin-primary-button"
        onSubmit={(input) =>
          onAction(
            () => createPost({ ...input, slug: slugify(input.title) }),
            input.post_type === "impact" ? "Rezultatul a fost salvat." : "Articolul a fost salvat.",
          )
        }
      />
      <div className="mt-4 grid gap-2">
        {posts.map((post) => (
          <div
            key={post.id}
            className="flex flex-wrap items-center justify-between gap-2 border border-border-subtle px-3 py-2"
          >
            <span className="text-sm font-medium">{post.title}</span>
            <span className="text-xs text-brand-emerald">
              {post.post_type === "impact" ? "Rezultat" : "Noutate"}
              {post.category && post.category !== "general" && ` · ${CATEGORY_LABELS[post.category]}`}
            </span>
            <span className="text-xs text-text-secondary">
              {STATUS_LABELS[post.status]}
              {isPinned(post) && " · Fixat"}
              {post.is_expired && " · Expirat"}
            </span>
            <details className="motion-disclosure text-xs">
              <summary className="cursor-pointer font-semibold text-brand-emerald">Editează</summary>
              <PostForm
                post={post}
                busy={busy}
                submitLabel="Salvează modificările"
                submitClass="admin-secondary-button"
                onSubmit={({ cover_image_url, ...input }) =>
                  onAction(
                    () =>
                      updateAdminPost(post.id, {
                        ...input,
                        ...changedUrl("cover_image_url", cover_image_url ?? null, post.cover_image_url),
                      }),
                    "Articolul a fost actualizat.",
                  )
                }
              />
            </details>
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                if (window.confirm("Ștergi acest articol?")) {
                  void onAction(() => deleteAdminPost(post.id), "Articolul a fost șters.");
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
  );
});
