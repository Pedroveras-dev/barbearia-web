import "server-only";

import { sql } from "drizzle-orm";

import { appendAudit } from "@/server/auth/audit";
import { fail, type Result } from "@/server/auth/types";
import { parseContentStrict } from "@/server/branding/content";
import { parseThemeStrict } from "@/server/branding/theme";
import { getDb } from "@/server/db/client";
import { shopBranding } from "@/server/db/schema";

import { findShopBySlug } from "./shops";

/**
 * Technical configuration of a shop's identity (CLI, platform team). Input is
 * validated strictly (hex colors, enums, AA contrast, text limits) and only
 * the targeted shop's row changes. There is no owner editor in this phase.
 */
export async function setShopBranding(
  input: { slug?: string; data: unknown; operator?: string },
  now: Date,
): Promise<Result<{ shopId: string }, "invalid_input" | "not_found">> {
  const operator = input.operator?.trim();
  if (!operator) return fail("invalid_input", "operator: informe quem executa a operação");
  const data = typeof input.data === "object" && input.data !== null ? (input.data as Record<string, unknown>) : {};
  const extra = Object.keys(data).filter((key) => key !== "theme" && key !== "content");
  const theme = parseThemeStrict(data.theme);
  const content = parseContentStrict(data.content);
  const issues = [...extra.map((key) => `unknown:${key}`), ...(theme.ok ? [] : theme.issues), ...(content.ok ? [] : content.issues)];
  if (issues.length > 0 || !theme.ok || !content.ok) return fail("invalid_input", issues.join(", "));

  const shop = input.slug ? await findShopBySlug(input.slug) : null;
  if (!shop) return fail("not_found", "Barbearia não encontrada");

  await getDb().transaction(async (tx) => {
    await tx
      .insert(shopBranding)
      .values({ shopId: shop.id, theme: theme.theme, content: content.content, updatedAt: now })
      .onConflictDoUpdate({ target: shopBranding.shopId, set: { theme: theme.theme, content: content.content, updatedAt: sql`now()` } });
    await appendAudit(tx, { shopId: shop.id, actor: { type: "operator", label: operator }, action: "shop.branding_updated", at: now });
  });
  return { ok: true, data: { shopId: shop.id } };
}

/** True when the shop has no branding row yet (seed uses it to stay idempotent). */
export async function hasBranding(slug: string): Promise<boolean> {
  const shop = await findShopBySlug(slug);
  if (!shop) return false;
  const rows = await getDb().execute(sql`select 1 from shop_branding where shop_id = ${shop.id}`);
  return rows.rows.length > 0;
}
