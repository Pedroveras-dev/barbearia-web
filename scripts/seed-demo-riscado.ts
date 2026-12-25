import { readFileSync } from "node:fs";

import { sql } from "drizzle-orm";

import { saveHaircut } from "@/features/haircuts/server/catalog";
import { closeDb, getDb } from "@/server/db/client";
import { toShopId, type ShopId } from "@/server/db/shop-id";
import { tenantDb } from "@/server/db/tenant";
import { setShopBranding } from "@/server/platform/branding";
import { onboardShop } from "@/server/platform/onboarding";
import { setQueueSettings } from "@/server/platform/queue-settings";
import { findShopBySlug } from "@/server/platform/shops";

import { loadLocalEnv } from "./load-local-env";
import { printOneTimeCode } from "./one-time-code";

/**
 * Demonstration shop "Riscado" with the data drawn in the Figma prototype
 * (Rodada 1): identity, hours, Rafael and Bruno, five services with their
 * prices, six published haircuts. Fictitious data for the test site only.
 *
 * Usage: DEMO_SHOP_SLUG=<slug> npm run demo:riscado
 * - the slug must be given explicitly (no default), so a typo cannot touch another shop;
 * - a shop that exists and is not marked as demonstration is refused;
 * - a database other than the local one needs ALLOW_NON_LOCAL_DEMO=yes;
 * - idempotent: what already exists is kept (barbers by username, services by name).
 * The owner's one-time code goes to this terminal only.
 */
const OPERATOR = "seed-demo-riscado";
const BARBERS = [
  { username: "rafael", name: "Rafael" },
  { username: "bruno", name: "Bruno" },
] as const;
const WEEK = {
  sun: [],
  mon: [["09:00", "12:00"], ["14:00", "20:00"]],
  tue: [["09:00", "12:00"], ["14:00", "20:00"]],
  wed: [["09:00", "12:00"], ["14:00", "20:00"]],
  thu: [["09:00", "12:00"], ["14:00", "20:00"]],
  fri: [["09:00", "12:00"], ["14:00", "20:00"]],
  sat: [["08:00", "14:00"]],
};
// Figma C1 price table and C5/C6: who offers what, for how much and how long.
const SERVICES: { name: string; minutes: number; prices: Partial<Record<"rafael" | "bruno", number>> }[] = [
  { name: "Corte degradê", minutes: 40, prices: { rafael: 4500, bruno: 4000 } },
  { name: "Corte social", minutes: 30, prices: { bruno: 3500 } },
  { name: "Corte + barba", minutes: 70, prices: { rafael: 7000 } },
  { name: "Barba completa", minutes: 30, prices: { rafael: 3000 } },
  { name: "Pezinho e sobrancelha", minutes: 15, prices: { rafael: 1500, bruno: 1500 } },
];

function guard(): string {
  const slug = process.env.DEMO_SHOP_SLUG?.trim();
  if (!slug) throw new Error("Informe DEMO_SHOP_SLUG=<slug da barbearia de demonstração>");
  const host = new URL(process.env.DATABASE_URL ?? "postgres://invalid").hostname;
  const local = ["127.0.0.1", "localhost", "::1", "[::1]"].includes(host);
  if (!local && process.env.ALLOW_NON_LOCAL_DEMO !== "yes") throw new Error("Banco fora da máquina: confirme com ALLOW_NON_LOCAL_DEMO=yes");
  return slug;
}

async function ensureShop(slug: string): Promise<ShopId> {
  const existing = await findShopBySlug(slug);
  if (existing) {
    const stored = await tenantDb(existing.id).branding.get();
    const content: unknown = stored && typeof stored === "object" && "content" in stored ? stored.content : null;
    const demo = content && typeof content === "object" && "demo" in content && content.demo === true;
    if (stored && !demo) throw new Error(`${slug} existe e não é de demonstração: nada alterado`);
    console.log(`Já existe: ${slug}`);
    return existing.id;
  }
  const result = await onboardShop({ slug, name: "Riscado", ownerUsername: "marcos", operator: OPERATOR }, new Date());
  if (!result.ok) throw new Error(`${slug}: ${result.error.message}`);
  console.log(`Criada: ${slug} (Riscado); dono: marcos`);
  printOneTimeCode(`o dono de ${slug}`, result.data);
  return result.data.shop.id;
}

/** Barbers of the demonstration have no password: they are bookable names, not accounts anyone uses. */
async function ensureBarbers(shopId: ShopId): Promise<Record<string, string>> {
  const ids: Record<string, string> = {};
  for (const [position, barber] of BARBERS.entries()) {
    const found = await getDb().execute<{ id: string }>(sql`select id from users where shop_id = ${shopId} and username = ${barber.username}`);
    let id = found.rows[0]?.id;
    if (!id) {
      const created = await getDb().execute<{ id: string }>(sql`insert into users (shop_id, username, role) values (${shopId}, ${barber.username}, 'barber') returning id`);
      id = created.rows[0]?.id;
    }
    if (!id) throw new Error(`barbeiro ${barber.username}`);
    ids[barber.username] = id;
    if (!(await tenantDb(shopId).agenda.saveBarber({ userId: id, displayName: barber.name, bookable: true, hours: WEEK, position }))) throw new Error(`perfil ${barber.name}`);
  }
  return ids;
}

async function ensureServices(shopId: ShopId, barbers: Record<string, string>): Promise<void> {
  const agenda = tenantDb(shopId).agenda;
  const existing = await agenda.listServices();
  for (const [position, service] of SERVICES.entries()) {
    const id = existing.find((s) => s.name === service.name)?.id ?? (await agenda.saveService({ name: service.name, bufferMinutes: 0, active: true, position }));
    if (!id) throw new Error(`serviço ${service.name}`);
    for (const [username, priceCents] of Object.entries(service.prices)) {
      const barberUserId = barbers[username];
      if (!barberUserId || !(await agenda.saveOffer({ barberUserId, serviceId: id, priceCents, durationMinutes: service.minutes, active: true }))) throw new Error(`preço ${service.name}`);
    }
  }
}

async function ensureCatalog(shopId: ShopId): Promise<void> {
  const db = tenantDb(shopId).haircuts;
  const taken = new Set((await db.list()).map((row) => row.slug));
  const items: { slug: string }[] = JSON.parse(readFileSync("scripts/demo/riscado-catalog.json", "utf8"));
  const missing = items.filter((item) => !taken.has(item.slug));
  await getDb().transaction(async (tx) => {
    for (const item of missing) {
      const result = await saveHaircut(shopId, item, tenantDb(shopId, tx).haircuts);
      if (!result.ok) throw new Error(`${item.slug}: ${result.error.message}`);
    }
  });
  console.log(`Vitrine: ${missing.length} corte(s) novo(s), ${items.length - missing.length} já existiam`);
}

async function main(): Promise<void> {
  loadLocalEnv();
  const slug = guard();
  const shopId = toShopId(await ensureShop(slug));
  const now = new Date();
  for (const [label, run] of [
    ["identidade", () => setShopBranding({ slug, data: JSON.parse(readFileSync("scripts/demo/riscado-theme.json", "utf8")), operator: OPERATOR }, now)],
    ["horário", () => setQueueSettings({ slug, data: JSON.parse(readFileSync("scripts/demo/riscado-queue.json", "utf8")), operator: OPERATOR }, now)],
  ] as const) {
    const result = await run();
    if (!result.ok) throw new Error(`${label}: ${result.error.message}`);
    console.log(`Aplicado: ${label}`);
  }
  // Booking on (lead 60 min, a start every 40 min, 30 days ahead, 2 active bookings per phone), no deposit.
  await tenantDb(shopId).agenda.saveSettings({ version: 1, minLeadMinutes: 60, slotStepMinutes: 40, horizonDays: 30, maxActivePerPhone: 2 }, null);
  await ensureServices(shopId, await ensureBarbers(shopId));
  console.log("Agenda: Rafael e Bruno, 5 serviços");
  await ensureCatalog(shopId);
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => closeDb());
