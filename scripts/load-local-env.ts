import { existsSync } from "node:fs";

/** Loads .env.local for CLI scripts (Next.js loads it by itself for the app). */
export function loadLocalEnv(): void {
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
}

/** Development-only scripts refuse anything but the loopback database. */
export function assertLocalDatabase(): void {
  const host = new URL(process.env.DATABASE_URL ?? "postgres://invalid").hostname;
  if (!["127.0.0.1", "localhost", "::1", "[::1]"].includes(host)) {
    throw new Error("Este script só roda no banco de desenvolvimento local");
  }
}
