import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    serverActions: {
      // T10 photo and logo uploads (docs/claude/MIDIA.md). The media service refuses more than
      // 8 MB of image; this limit covers that file plus the multipart overhead (boundaries, part
      // headers, the other fields). It stays below the 10 MB the proxy buffers by default
      // (proxyClientMaxBodySize), above which the body would be silently truncated.
      // Docs: node_modules/next/dist/docs/01-app/03-api-reference/05-config/01-next-config-js/serverActions.md
      bodySizeLimit: "9mb",
    },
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
