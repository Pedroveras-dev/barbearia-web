import "server-only";

import { normalizeBrPhone } from "@/lib/br-phone";
import { appendAudit } from "@/server/auth/audit";
import { withStaffLock } from "@/server/auth/staff";
import { fail, type AuthSession, type Result } from "@/server/auth/types";
import { tenantDb } from "@/server/db/tenant";
import { invalidateQueueData } from "@/server/protection/public-reads";
import { parseQueueSettingsStrict, type WeeklyHours } from "@/server/queue/opening-hours";

import { parseContentStrict, resolveContent } from "./content";

/**
 * The owner edits the shop's public text, contacts and opening hours in the
 * panel (Jp, 17/12/2026), with the same strict validation as the platform
 * command. Role and active flag are re-read in the transaction
 * ("shop.manage_public"); the shop is always the session's. The theme and the
 * "demo" mark stay with the platform team.
 */
export type ProfileInput = { tagline: string; about: string; neighborhood: string; address: string; whatsapp: string; phone: string };
type EditError = "invalid_input" | "forbidden";

const FIELD_LABEL: Record<string, string> = {
  tagline: "Frase de apresentação",
  about: "Sobre a barbearia",
  neighborhood: "Bairro",
  address: "Endereço",
};

export async function saveShopProfile(session: AuthSession, input: ProfileInput, now: Date): Promise<Result<null, EditError>> {
  const draft: Record<string, string> = {};
  for (const key of ["tagline", "about", "neighborhood", "address"] as const) {
    const value = input[key].trim();
    if (value !== "") draft[key] = value;
  }
  for (const [key, label] of [["whatsapp", "WhatsApp"], ["phone", "Telefone"]] as const) {
    if (input[key].trim() === "") continue;
    const digits = normalizeBrPhone(input[key]);
    if (!digits) return fail("invalid_input", `${label} inválido: use DDD e número, por exemplo (85) 98888-7777.`);
    draft[key] = digits;
  }
  const parsed = parseContentStrict(draft);
  if (!parsed.ok) {
    const key = parsed.issues[0]?.replace("content.", "") ?? "";
    return fail("invalid_input", `${FIELD_LABEL[key] ?? "Texto"} muito longo.`);
  }

  const result = await withStaffLock(session, "shop.manage_public", async (tx) => {
    const db = tenantDb(session.shopId, tx);
    const current = resolveContent((await db.branding.get())?.content);
    await db.branding.saveContent({ ...parsed.content, ...(current.demo ? { demo: true } : {}) }, now);
    await appendAudit(tx, { shopId: session.shopId, actor: { type: "user", userId: session.userId }, action: "shop.content_updated", at: now });
    return null;
  });
  return result.ok ? result : fail("forbidden", "Só o dono altera os dados da barbearia.");
}

export async function saveOpeningHours(session: AuthSession, input: { hours: WeeklyHours; fullThresholdMinutes: number }, now: Date): Promise<Result<null, EditError>> {
  const parsed = parseQueueSettingsStrict({ version: 1, ...input });
  if (!parsed.ok) return fail("invalid_input", "Horário inválido: confira se os intervalos de um mesmo dia não se sobrepõem, e o limite da fila cheia (1 a 720 minutos).");
  const result = await withStaffLock(session, "shop.manage_public", async (tx) => {
    await tenantDb(session.shopId, tx).queue.saveSettings({ version: 1, ...parsed.settings }, now);
    await appendAudit(tx, { shopId: session.shopId, actor: { type: "user", userId: session.userId }, action: "shop.queue_settings_updated", at: now });
    return null;
  });
  if (!result.ok) return fail("forbidden", "Só o dono altera os dados da barbearia.");
  invalidateQueueData(session.shopId);
  return result;
}
