import { existsSync } from "node:fs";

/**
 * Resolves the integration-test database URL and refuses anything that does not
 * look like a disposable local test database: tests truncate every table.
 */
export function resolveTestDatabaseUrl(): string {
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
  const raw = process.env.TEST_DATABASE_URL;
  if (!raw) throw new Error("TEST_DATABASE_URL is not set (see .env.example)");
  const url = new URL(raw);
  const databaseName = url.pathname.replace(/^\//, "");
  if (!databaseName.endsWith("_test")) {
    throw new Error("TEST_DATABASE_URL must point to a database whose name ends with _test");
  }
  if (!["127.0.0.1", "localhost", "::1"].includes(url.hostname) && process.env.CI !== "true") {
    throw new Error("TEST_DATABASE_URL must be local (or run with CI=true)");
  }
  return raw;
}
