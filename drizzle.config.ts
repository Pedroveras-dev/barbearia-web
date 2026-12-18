import { existsSync } from "node:fs";

import { defineConfig } from "drizzle-kit";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const url = process.env.DATABASE_URL ?? "";
const writesToDatabase = process.argv.some((arg) => ["migrate", "push"].includes(arg));

// Guide: migrations only on an authorized destination, never on build or per request.
// Locally, only the loopback dev database is accepted unless explicitly overridden.
if (writesToDatabase) {
  const host = url ? new URL(url).hostname : "";
  const isLocal = ["127.0.0.1", "localhost", "::1"].includes(host);
  if (!isLocal && process.env.ALLOW_NON_LOCAL_MIGRATION !== "yes") {
    throw new Error("Refusing to migrate a non-local database without ALLOW_NON_LOCAL_MIGRATION=yes");
  }
}

export default defineConfig({
  schema: ["./src/server/db/schema.ts", "./src/server/db/schema-media.ts", "./src/server/db/schema-agenda.ts", "./src/server/db/schema-payments.ts", "./src/server/db/schema-second-factor.ts", "./src/server/db/schema-customer-auth.ts"],
  out: "./drizzle",
  dialect: "postgresql",
  dbCredentials: { url },
  strict: true,
  verbose: true,
});
