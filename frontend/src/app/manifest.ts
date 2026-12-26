import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Consiliul Școlar al Elevilor CNEAB",
    short_name: "CȘE CNEAB",
    description:
      "Noutăți, evenimente și rezultate ale Consiliului Școlar al Elevilor CNEAB Brașov.",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#f5f8f5",
    theme_color: "#0f2744",
    categories: ["education"],
    icons: [
      {
        src: "/icon-192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
      },
    ],
  };
}
