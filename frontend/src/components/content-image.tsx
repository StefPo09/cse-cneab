"use client";

import Image, { type ImageProps } from "next/image";

import { isMediaUrl, mediaVariant, type MediaInfo } from "@/lib/media";

/**
 * A picture chosen by an editor. Uploads use their generated sizes and, unless this
 * use has its own, their alternative text; external links are shown as they are.
 */
export function ContentImage({
  src,
  media,
  alt: written,
  fallbackAlt,
  ...props
}: Omit<ImageProps, "src" | "alt" | "loader" | "unoptimized"> & {
  src: string;
  media?: MediaInfo | null;
  /** The text written for this particular use; it wins over the upload's own. */
  alt?: string | null;
  fallbackAlt: string;
}) {
  const uploaded = media && isMediaUrl(src) ? media : null;
  const alt =
    written || (uploaded?.decorative ? "" : uploaded?.alt || fallbackAlt);
  return uploaded ? (
    <Image
      {...props}
      src={src}
      alt={alt}
      loader={({ width }) => mediaVariant(src, uploaded.widths, width)}
    />
  ) : (
    <Image {...props} src={src} alt={alt} unoptimized />
  );
}
