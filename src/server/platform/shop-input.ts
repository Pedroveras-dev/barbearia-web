import { z } from "zod";

/** Reserved by the guide (section 2.4, item 6). */
const GUIDE_RESERVED_SLUGS = ["www", "api", "painel", "admin", "app", "status"] as const;

/**
 * Proposed extension of "e semelhantes" (pending product confirmation):
 * infrastructure and platform names that must never become a tenant subdomain.
 */
const PROPOSED_RESERVED_SLUGS = [
  "mail",
  "staging",
  "cdn",
  "static",
  "assets",
  "docs",
  "suporte",
  "plataforma",
  "operador",
] as const;

export const RESERVED_SHOP_SLUGS: ReadonlySet<string> = new Set([
  ...GUIDE_RESERVED_SLUGS,
  ...PROPOSED_RESERVED_SLUGS,
]);

/** DNS label: lowercase letters, digits and inner hyphens; 3–63 chars (length floor is a proposal). */
export const shopSlugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(3)
  .max(63)
  .regex(/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/, "Use letras minúsculas, números e hífen interno")
  .refine((slug) => !RESERVED_SHOP_SLUGS.has(slug), "Endereço reservado pela plataforma");

export const createShopInputSchema = z.object({
  slug: shopSlugSchema,
  name: z.string().trim().min(1).max(120),
});

export type CreateShopInput = z.infer<typeof createShopInputSchema>;
