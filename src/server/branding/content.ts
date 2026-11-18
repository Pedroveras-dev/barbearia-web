import { z } from "zod";

/** Public text of a shop (pure). Plain text only; React escapes it on render. */
export type ShopContent = { tagline?: string; about?: string; neighborhood?: string };

const LIMITS: Record<keyof ShopContent, number> = { tagline: 120, about: 500, neighborhood: 60 };

export function resolveContent(raw: unknown): ShopContent {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return {};
  const input = raw as Record<string, unknown>;
  const content: ShopContent = {};
  for (const key of Object.keys(LIMITS) as (keyof ShopContent)[]) {
    const value = input[key];
    if (typeof value !== "string") continue;
    const text = value.trim();
    if (text.length > 0 && text.length <= LIMITS[key]) content[key] = text;
  }
  return content;
}

const strictSchema = z
  .object({
    tagline: z.string().trim().min(1).max(LIMITS.tagline).optional(),
    about: z.string().trim().min(1).max(LIMITS.about).optional(),
    neighborhood: z.string().trim().min(1).max(LIMITS.neighborhood).optional(),
  })
  .strict();

/** Operator input: rejected when invalid instead of silently trimmed. */
export function parseContentStrict(raw: unknown): { ok: true; content: ShopContent } | { ok: false; issues: string[] } {
  const parsed = strictSchema.safeParse(raw ?? {});
  return parsed.success
    ? { ok: true, content: parsed.data }
    : { ok: false, issues: parsed.error.issues.map((issue) => `content.${issue.path.join(".")}`) };
}
