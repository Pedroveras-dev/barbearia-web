import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const rawDataAccess = {
  patterns: [
    {
      group: ["@/server/db/client", "@/server/platform/*", "drizzle-orm", "drizzle-orm/*", "pg"],
      message: "Use tenantDb(shopId) via a feature server module; raw/platform data access stays in src/server.",
    },
  ],
};

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      "@typescript-eslint/no-explicit-any": "error",
      "max-lines": ["error", { max: 350 }],
    },
  },
  {
    // Guide 2.1/2.4: app and features never touch raw or platform database access.
    files: ["src/app/**", "src/features/**", "src/components/**"],
    rules: { "no-restricted-imports": ["error", rawDataAccess] },
  },
  // dist/runtime/data: the on-premise package and its runtime, generated and git-ignored.
  globalIgnores([".next/**", "out/**", "build/**", "next-env.d.ts", "drizzle/meta/**", "dist/**", "runtime/**", "data/**"]),
]);

export default eslintConfig;
