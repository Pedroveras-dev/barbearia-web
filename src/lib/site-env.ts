import { z } from "zod";

/**
 * Public-site configuration (T11, decisions of Jp on 29/11/2026). Server-only
 * values read lazily; none of them is a secret, but none uses NEXT_PUBLIC_.
 *
 * - APP_ENV: "local" (default), "staging" or "production". Pages show which
 *   environment served them (docs/claude/PLATAFORMA.md).
 * - SITE_INDEXING=allow is honored ONLY when APP_ENV=production. Everything
 *   else (local, staging, missing variable) is noindex. Turning it on needs
 *   the production domain and the team's acceptance (D-J05).
 * - PLATFORM_NAME: product name on the platform page and titles. Default "Barbearia Web".
 * - PLATFORM_CONTACT_WHATSAPP / PLATFORM_CONTACT_EMAIL: only a contact the team
 *   confirmed. Empty = the platform page shows no contact (never invented).
 * - DEMO_SHOP_SLUGS: comma-separated fictitious shops linked from the platform
 *   page OUTSIDE production only.
 */
export type AppEnv = "local" | "staging" | "production";
export type SiteEnv = {
  appEnv: AppEnv;
  /** True only in production with SITE_INDEXING=allow. */
  indexable: boolean;
  platformName: string;
  contact: { whatsapp: string | null; email: string | null };
  /** Empty in production, whatever the variable says. */
  demoShopSlugs: string[];
};

const BR_PHONE_DIGITS = /^55[1-9][0-9][0-9]{8,9}$/;
const SLUG = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const optional = (schema: z.ZodType<string>) => z.preprocess((value) => (value === "" ? undefined : value), schema.optional());

const schema = z.object({
  APP_ENV: z.enum(["local", "staging", "production"]).default("local"),
  SITE_INDEXING: z.preprocess((value) => (value === "" ? undefined : value), z.enum(["allow", "deny"]).default("deny")),
  PLATFORM_NAME: optional(z.string().trim().min(1).max(60)),
  PLATFORM_CONTACT_WHATSAPP: optional(z.string().regex(BR_PHONE_DIGITS)),
  PLATFORM_CONTACT_EMAIL: optional(z.email().max(120)),
  DEMO_SHOP_SLUGS: optional(z.string().max(300)),
});

/** Pure: parses an environment-like object. Invalid values fail loudly (field names only, never values). */
export function parseSiteEnv(source: Record<string, string | undefined>): SiteEnv {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    throw new Error(`Invalid site environment: ${parsed.error.issues.map((issue) => issue.path.join(".")).join(", ")}`);
  }
  const env = parsed.data;
  const production = env.APP_ENV === "production";
  const slugs = (env.DEMO_SHOP_SLUGS ?? "")
    .split(",")
    .map((slug) => slug.trim())
    .filter((slug) => SLUG.test(slug));
  return {
    appEnv: env.APP_ENV,
    indexable: production && env.SITE_INDEXING === "allow",
    platformName: env.PLATFORM_NAME ?? "Barbearia Web",
    contact: { whatsapp: env.PLATFORM_CONTACT_WHATSAPP ?? null, email: env.PLATFORM_CONTACT_EMAIL ?? null },
    demoShopSlugs: production ? [] : [...new Set(slugs)].slice(0, 10),
  };
}

let cached: SiteEnv | undefined;

export function getSiteEnv(): SiteEnv {
  cached ??= parseSiteEnv(process.env);
  return cached;
}
