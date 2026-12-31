// The images Next.js is allowed to fetch and resize, read by next.config.ts and
// by the components. Anything else loads directly from its own address.
export const remoteImagePatterns = [
  {
    protocol: "https" as const,
    hostname: "cneab.ro",
    port: "",
    pathname: "/wp/wp-content/uploads/**",
    search: "",
  },
];

// Top-level PNG files and the BEx group photo from public/, so the optimizer
// cannot be pointed at /api/* or other routes of this site.
export const localImagePatterns = [
  { pathname: "/*.png", search: "" },
  { pathname: "/bex-group.jpg", search: "" },
];

const LOCAL_IMAGE = /^\/[^/\\?#]+\.png$/;
const UPLOADS_PATH = "/wp/wp-content/uploads/";

export function isOptimizableImage(src: string): boolean {
  if (LOCAL_IMAGE.test(src)) return true;
  if (src === "/bex-group.jpg") return true;
  if (!URL.canParse(src)) return false;

  const url = new URL(src);
  return (
    url.protocol === "https:" &&
    url.hostname === "cneab.ro" &&
    url.port === "" &&
    url.search === "" &&
    url.pathname.startsWith(UPLOADS_PATH) &&
    // The optimizer refuses SVG files.
    !url.pathname.toLowerCase().endsWith(".svg")
  );
}
