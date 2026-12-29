import type { Post } from "@/lib/api";
import { CATEGORY_LABELS, TAG_LABELS, isPinned } from "@/lib/posts";

const badge = "inline-flex items-center gap-1 border px-2 py-0.5 text-xs font-semibold";

/** Every state is written out, so none of them depends on colour alone. */
export function PostLabels({
  post,
  className = "",
}: {
  post: Pick<Post, "category" | "is_pinned" | "is_expired">;
  className?: string;
}) {
  const important = post.category === "important";
  const category =
    post.category && post.category !== "general" ? CATEGORY_LABELS[post.category] : null;
  const pinned = isPinned(post);
  if (!category && !pinned && !post.is_expired) return null;

  return (
    <p className={`flex flex-wrap gap-2 ${className}`}>
      {pinned && <span className={`${badge} border-brand-navy bg-brand-navy text-white`}>Fixat</span>}
      {category && (
        <span
          className={`${badge} text-brand-navy ${
            important ? "border-2 border-brand-navy bg-brand-gold" : "border-border-subtle bg-brand-navy-soft"
          }`}
        >
          {important && <span aria-hidden="true">!</span>}
          {category}
        </span>
      )}
      {post.is_expired && (
        <span className={`${badge} border-border-subtle text-text-secondary`}>Expirat</span>
      )}
    </p>
  );
}

export function PostTags({ post, className = "" }: { post: Pick<Post, "tags">; className?: string }) {
  if (!post.tags?.length) return null;
  return (
    <ul aria-label="Etichete" className={`flex flex-wrap gap-2 text-xs text-text-secondary ${className}`}>
      {post.tags.map((tag) => (
        <li key={tag} className="border border-border-subtle px-2 py-0.5">
          {TAG_LABELS[tag]}
        </li>
      ))}
    </ul>
  );
}
