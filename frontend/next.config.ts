import type { NextConfig } from "next";

import { deliveryHeaders } from "./src/lib/delivery-headers";
import { localImagePatterns, remoteImagePatterns } from "./src/lib/image-sources";

const backendUrl = (process.env.BACKEND_URL ?? "http://127.0.0.1:8000").replace(
  /\/+$/,
  "",
);

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  images: {
    remotePatterns: remoteImagePatterns,
    localPatterns: localImagePatterns,
    formats: ["image/avif", "image/webp"],
    deviceSizes: [640, 750, 828, 1080, 1200, 1920, 2048],
    // A redirect would be followed without checking the patterns again.
    maximumRedirects: 0,
    maximumResponseBody: 10_000_000,
    maximumDiskCacheSize: 200_000_000,
  },
  async headers() {
    return deliveryHeaders;
  },
  async rewrites() {
    return [
      {
        source: "/api/v1/:path*",
        destination: `${backendUrl}/api/v1/:path*`,
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
