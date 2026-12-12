import { z } from "zod";

/**
 * Licence configuration. The public key is safe to ship; the private key is
 * NOT part of this schema on purpose — only the platform team's issuer uses it.
 */
const schema = z.object({
  LICENSE_PUBLIC_KEY: z.string().trim().optional(),
  LICENSE_FILE: z.string().trim().min(1).default(".data/license.json"),
  LICENSE_STATE_FILE: z.string().trim().min(1).default(".data/license-state.json"),
  /** A backwards clock jump larger than this is treated as tampering. */
  LICENSE_CLOCK_ROLLBACK_TOLERANCE_SECONDS: z.coerce.number().int().min(0).max(86_400).default(300),
});

export type LicenseConfig = {
  /** null when the installation has no public key yet: the app stays read-only. */
  publicKey: string | null;
  tokenPath: string;
  clockPath: string;
  rollbackToleranceMs: number;
};

export function parseLicenseConfig(env: Record<string, string | undefined>): LicenseConfig {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    const fields = parsed.error.issues.map((issue) => issue.path.join(".")).join(", ");
    throw new Error(`Invalid licence configuration: ${fields}`);
  }
  const data = parsed.data;
  return {
    publicKey: data.LICENSE_PUBLIC_KEY && data.LICENSE_PUBLIC_KEY.length > 0 ? data.LICENSE_PUBLIC_KEY : null,
    tokenPath: data.LICENSE_FILE,
    clockPath: data.LICENSE_STATE_FILE,
    rollbackToleranceMs: data.LICENSE_CLOCK_ROLLBACK_TOLERANCE_SECONDS * 1000,
  };
}
