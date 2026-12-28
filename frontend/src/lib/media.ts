// Uploaded files are served by the API under this path; other links are external.
export const MEDIA_PREFIX = "/api/v1/media/files/";

/** Details the API adds next to a URL that points into the media library. */
export type MediaInfo = {
  alt: string | null;
  decorative: boolean | number;
  width: number | null;
  height: number | null;
  widths: number[];
};

export function isMediaUrl(value: string): boolean {
  return value.startsWith(MEDIA_PREFIX);
}

/** The smallest generated size that still covers `width` pixels. */
export function mediaVariant(url: string, widths: number[], width: number): string {
  const match = widths.find((candidate) => candidate >= width);
  return match ? url.replace(/\.(\w+)$/, `-${match}.$1`) : url;
}
