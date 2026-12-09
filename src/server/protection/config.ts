import { z } from "zod";

/**
 * Protection limits (audit plan, docs/claude/SEGURANCA.md). Every value is an
 * initial proposal to calibrate on staging with the real machine, read from
 * the environment, never fixed in code. Invalid values fail loudly, naming
 * only the field.
 */
const int = (min: number, max: number, fallback: number) =>
  z.preprocess((value) => (value === "" || value === undefined ? undefined : Number(value)), z.number().int().min(min).max(max).default(fallback));

const schema = z.object({
  /** C1.1: how long the public queue read is reused per shop. 0 disables. */
  PUBLIC_QUEUE_CACHE_MS: int(0, 10_000, 2_000),
  /** Shop lookup by host (proxy, every request). Unknown hosts are cached for at most 5 s. 0 disables. */
  SHOP_LOOKUP_CACHE_MS: int(0, 300_000, 30_000),
  /** C1.3: concurrent public reads per shop, how many may wait, and for how long. */
  PUBLIC_READS_PER_SHOP: int(1, 50, 3),
  PUBLIC_READ_QUEUE: int(0, 1_000, 20),
  PUBLIC_READ_WAIT_MS: int(50, 30_000, 2_000),
  /** C1.3: public reads use their own pool, so the panel, login and webhooks keep theirs. */
  PUBLIC_DB_POOL_MAX: int(1, 100, 5),
  DB_POOL_MAX: int(1, 200, 10),
  /** C1.2: requests per minute per client IP and host (only with a trusted client IP header). */
  RATE_LIMIT_PER_MINUTE: int(10, 100_000, 120),
  /** C1.2: header the reverse proxy sets with the real client IP (e.g. x-real-ip). Unset = no per-IP limit. */
  TRUSTED_CLIENT_IP_HEADER: z.preprocess(
    (value) => (value === "" ? undefined : value),
    z.string().regex(/^[a-z0-9-]{1,64}$/).optional(),
  ),
  /**
   * Argon2 computations at once in this process (each takes about 19 MiB), how
   * many may wait, and for how long. Login with random usernames from many IPs
   * cannot exhaust the memory: past the limit the login answers "try again".
   */
  ARGON2_MAX_CONCURRENT: int(1, 64, 4),
  ARGON2_MAX_QUEUE: int(0, 10_000, 64),
  ARGON2_WAIT_MS: int(100, 60_000, 10_000),
  /** C1.5: Content-Security-Policy as report-only (default, as the plan asks), enforced, or off. */
  CSP_MODE: z.preprocess((value) => (value === "" ? undefined : value), z.enum(["report-only", "enforce", "off"]).default("report-only")),
});

export type ProtectionConfig = z.infer<typeof schema>;

export function parseProtectionConfig(source: Record<string, string | undefined>): ProtectionConfig {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    throw new Error(`Invalid protection settings: ${parsed.error.issues.map((issue) => issue.path.join(".")).join(", ")}`);
  }
  return parsed.data;
}

let cached: ProtectionConfig | undefined;

export function getProtectionConfig(): ProtectionConfig {
  cached ??= parseProtectionConfig(process.env);
  return cached;
}
