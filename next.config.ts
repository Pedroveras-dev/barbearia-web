import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // On-premise packaging (docs/claude/..): `next build` also emits a self-contained
  // server under `.next/standalone`, so the shop installation does not need the
  // source tree or dev dependencies to run. Static files are copied by the
  // packaging script (scripts/local/pack.ts).
  output: "standalone",
  // The diagnostics endpoint reads folders chosen at runtime (data volume,
  // backups, licence), which Turbopack cannot trace. Without this, the tracer
  // copies the whole repository — tests, docs and source — into the package
  // that goes to the shop. These files are never read by the server at runtime.
  outputFileTracingExcludes: {
    "/*": [
      "./data/**/*",
      "./dist/**/*",
      "./runtime/**/*",
      "./tests/**/*",
      "./docs/**/*",
      "./scripts/**/*",
      "./src/**/*",
      "./.git/**/*",
      "./*.md",
      "./compose.yaml",
      "./drizzle.config.ts",
      "./eslint.config.mjs",
      "./vitest.config.mts",
      "./tsconfig.json",
      "./tsconfig.tsbuildinfo",
    ],
  },
  // Route handlers load their runtime through `externalRequire`, which the
  // tracer cannot see; without these files the packaged server answers 500 on
  // every API route (verified on Next 16.4.6 with Turbopack).
  outputFileTracingIncludes: {
    "/*": [
      "./node_modules/next/dist/compiled/next-server/*.runtime.prod.js",
      // sharp loads libvips DLLs from its package folder at runtime, which the
      // tracer does not see; without them every image request fails (error 126).
      "./node_modules/@img/**/*",
    ],
  },
  // Audit plan C1.9: do not announce the framework. Pages and APIs get their security
  // headers from the proxy (src/server/protection/request-guard.ts); the static files
  // the proxy does not see get the ones below.
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/_next/static/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Cross-Origin-Resource-Policy", value: "same-site" },
        ],
      },
    ];
  },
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
