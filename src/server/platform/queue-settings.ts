import "server-only";

import { sql } from "drizzle-orm";

import { appendAudit } from "@/server/auth/audit";
import { fail, type Result } from "@/server/auth/types";
import { getDb } from "@/server/db/client";
import { queueSettings } from "@/server/db/schema";
import { invalidateQueueData } from "@/server/protection/public-reads";
import { parseQueueSettingsStrict } from "@/server/queue/opening-hours";

import { findShopBySlug } from "./shops";

/**
 * Technical configuration of a shop's queue thermometer (CLI, platform team):
 * weekly opening hours and the "fila cheia" threshold. Input is validated
 * strictly and only the targeted shop's row changes, with an audit entry.
 * There is no owner editor in this phase (T08 decides the panel).
 */
export async function setQueueSettings(
  input: { slug?: string; data: unknown; operator?: string },
  now: Date,
): Promise<Result<{ shopId: string }, "invalid_input" | "not_found">> {
  const operator = input.operator?.trim();
  if (!operator) return fail("invalid_input", "operator: informe quem executa a operação");
  const parsed = parseQueueSettingsStrict(input.data);
  if (!parsed.ok) return fail("invalid_input", parsed.issues.join(", "));

  const shop = input.slug ? await findShopBySlug(input.slug) : null;
  if (!shop) return fail("not_found", "Barbearia não encontrada");

  const config = { version: 1, ...parsed.settings };
  await getDb().transaction(async (tx) => {
    await tx
      .insert(queueSettings)
      .values({ shopId: shop.id, config, updatedAt: now })
      .onConflictDoUpdate({ target: queueSettings.shopId, set: { config, updatedAt: sql`now()` } });
    await appendAudit(tx, { shopId: shop.id, actor: { type: "operator", label: operator }, action: "shop.queue_settings_updated", at: now });
  });
  invalidateQueueData(shop.id);
  return { ok: true, data: { shopId: shop.id } };
}

/** True when the shop has no queue settings yet (seed uses it to stay idempotent). */
export async function hasQueueSettings(slug: string): Promise<boolean> {
  const shop = await findShopBySlug(slug);
  if (!shop) return false;
  const rows = await getDb().execute(sql`select 1 from queue_settings where shop_id = ${shop.id}`);
  return rows.rows.length > 0;
}
