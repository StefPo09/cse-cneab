import type { Metadata } from "next";

import { absoluteSiteUrl } from "@/lib/site";

// The official logo, used when there is no usable cover image.
const FALLBACK_IMAGE = {
  url: "/cse-cneab-logo.png",
  width: 1080,
  height: 1080,
  alt: "Sigla oficială CȘE CNEAB",
};

/** Social crawlers only accept absolute HTTPS images. */
function previewImageUrl(cover: string | null): string | null {
  if (!cover) return null;
  try {
    const url = new URL(cover, absoluteSiteUrl("/"));
    return url.protocol === "https:" ? url.toString() : null;
  } catch {
    return null;
  }
}

export function shareMetadata({
  title,
  content,
  path,
  cover,
  coverAlt,
  publishedTime,
  modifiedTime,
}: {
  title: string;
  content: string;
  path: string;
  cover: string | null;
  coverAlt: string;
  publishedTime?: string;
  modifiedTime?: string | null;
}): Metadata {
  const description = content.replace(/\s+/g, " ").trim().slice(0, 180);
  const image = previewImageUrl(cover);
  return {
    title,
    description,
    alternates: { canonical: path },
    // A page's openGraph replaces the layout's, so the site fields are repeated.
    openGraph: {
      type: "article",
      siteName: "Consiliul Școlar al Elevilor CNEAB",
      locale: "ro_RO",
      url: path,
      title,
      description,
      ...(publishedTime ? { publishedTime } : {}),
      ...(modifiedTime ? { modifiedTime } : {}),
      images: [image ? { url: image, alt: coverAlt } : FALLBACK_IMAGE],
    },
    // The square logo would be cropped in a large card.
    twitter: { card: image ? "summary_large_image" : "summary" },
  };
}
