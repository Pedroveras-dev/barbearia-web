import { sql } from "drizzle-orm";

import type { AuthSession } from "@/server/auth/types";
import { getDb } from "@/server/db/client";
import { toShopId, type ShopId } from "@/server/db/shop-id";
import { tenantDb } from "@/server/db/tenant";
import { DEFAULT_PAYMENT_POLICY } from "@/server/payments/policy";

/** Monday 14/12/2026, 08:00 in Fortaleza (11:00 UTC). */
export const NOW = new Date("2026-12-14T11:00:00.000Z");
export const DATE = "2026-12-14";
/** Local "HH:MM" of DATE as an ISO instant (UTC−3). */
export const at = (hhmm: string) => new Date(`${DATE}T${hhmm}:00.000-03:00`).toISOString();
export const later = (minutes: number, from = NOW) => new Date(from.getTime() + minutes * 60_000);

const ALL_DAY = { sun: [], mon: [["08:00", "20:00"]], tue: [["08:00", "20:00"]], wed: [["08:00", "20:00"]], thu: [["08:00", "20:00"]], fri: [["08:00", "20:00"]], sat: [] };

export type AgendaShop = { id: ShopId; owner: AuthSession; barber: AuthSession; serviceId: string };

async function insertUser(shopId: ShopId, username: string, role: "owner" | "barber"): Promise<AuthSession> {
  const result = await getDb().execute<{ id: string }>(sql`insert into users (shop_id, username, role) values (${shopId}, ${username}, ${role}) returning id`);
  const id = result.rows[0]?.id;
  if (!id) throw new Error("user insert failed");
  // Service functions re-read role and active flag in the transaction; the session id is not used.
  return { sessionId: "teste", userId: id, shopId, username, role };
}

/**
 * A shop with an owner and a barber, both bookable 08:00–20:00 on weekdays,
 * one 30 min service (+10 min margin) at R$ 35,00. `deposit` stores the
 * guide's payment policy (a deposit is charged only when payments are ready).
 */
export async function agendaShop(slug: string, options: { deposit?: boolean; maxActivePerPhone?: number } = {}): Promise<AgendaShop> {
  const created = await getDb().execute<{ id: string }>(sql`insert into shops (slug, name) values (${slug}, ${`Barbearia ${slug} (fictícia)`}) returning id`);
  const id = toShopId(created.rows[0]!.id);
  const owner = await insertUser(id, "dono", "owner");
  const barber = await insertUser(id, "barbeiro", "barber");
  const agenda = tenantDb(id).agenda;
  await agenda.saveSettings(
    { version: 1, minLeadMinutes: 60, slotStepMinutes: 30, horizonDays: 30, maxActivePerPhone: options.maxActivePerPhone ?? 2 },
    options.deposit ? DEFAULT_PAYMENT_POLICY : null,
  );
  for (const [user, name] of [[owner, "Dono"], [barber, "Barbeiro"]] as const) {
    if (!(await agenda.saveBarber({ userId: user.userId, displayName: `${name} ${slug}`, bookable: true, hours: ALL_DAY, position: 0 }))) throw new Error("profile");
  }
  const serviceId = await agenda.saveService({ name: "Corte", bufferMinutes: 10, active: true, position: 0 });
  if (!serviceId) throw new Error("service");
  for (const user of [owner, barber]) {
    if (!(await agenda.saveOffer({ barberUserId: user.userId, serviceId, priceCents: 3500, durationMinutes: 30, active: true }))) throw new Error("offer");
  }
  return { id, owner, barber, serviceId };
}

export const bookingInput = (shop: AgendaShop, hhmm: string, phone = "85988887777", name = "Cliente Teste") => ({
  barberId: shop.barber.userId,
  serviceId: shop.serviceId,
  date: DATE,
  startsAt: at(hhmm),
  name,
  phone,
  consent: true,
});
