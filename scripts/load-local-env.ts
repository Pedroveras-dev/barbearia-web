import { existsSync } from "node:fs";

/** Loads .env.local for CLI scripts (Next.js loads it by itself for the app). */
export function loadLocalEnv(): void {
  if (existsSync(".env.local")) process.loadEnvFile(".env.local");
}
