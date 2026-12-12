import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Parsing of the KEY=VALUE file the installer writes (`data/app.env`).
 * Kept separate from the tools so it can be tested without a server.
 */
export function parseEnvFile(text) {
  const result = {};
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.length === 0 || line.startsWith("#")) continue;
    const index = line.indexOf("=");
    if (index <= 0) continue;
    const key = line.slice(0, index).trim();
    if (!/^[A-Z][A-Z0-9_]*$/.test(key)) continue;
    let value = line.slice(index + 1).trim();
    if (value.length >= 2 && value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1);
    result[key] = value;
  }
  return result;
}

/** Adds the values the process does not already define (the environment wins). */
export function applyEnvFile(text, target = process.env) {
  const parsed = parseEnvFile(text);
  for (const [key, value] of Object.entries(parsed)) {
    if (target[key] === undefined) target[key] = value;
  }
  return parsed;
}

/**
 * Loads `<dataDir>/app.env` into the process before the layout is resolved:
 * the file is the source of the paths and ports the installer chose, so
 * resolving first would silently fall back to defaults.
 */
export function loadAppEnv(dataDir, target = process.env) {
  const file = join(dataDir, "app.env");
  if (!existsSync(file)) return null;
  // A malformed file must fail loudly, not look like a missing installation.
  return applyEnvFile(readFileSync(file, "utf8"), target);
}
