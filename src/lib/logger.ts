import "server-only";

import pino, { type DestinationStream, type Logger } from "pino";

/**
 * Central server logger (Pino, guide §2.3): JSON lines on stdout, no
 * transports or extra infrastructure. Secrets are redacted by path; callers
 * must still never log passwords, tokens, cookies, codes or full phone
 * numbers, and should prefer ids and error names over payloads.
 */
const SECRET_KEYS = ["password", "senha", "token", "codigo", "code", "cookie", "authorization"];
const REDACT_PATHS = [
  ...SECRET_KEYS,
  ...SECRET_KEYS.map((key) => `*.${key}`),
  "headers.cookie",
  "headers.authorization",
  "*.headers.cookie",
  "*.headers.authorization",
];

export function createLogger(options: { level?: string; stream?: DestinationStream } = {}): Logger {
  const level = options.level ?? process.env.LOG_LEVEL ?? (process.env.NODE_ENV === "test" ? "silent" : "info");
  return pino({ level, base: undefined, redact: { paths: REDACT_PATHS, censor: "[redigido]" } }, options.stream);
}

export const logger = createLogger();
