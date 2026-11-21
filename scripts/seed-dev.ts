import { readFileSync } from "node:fs";

import { saveHaircut } from "@/features/haircuts/server/catalog";
import { closeDb, getDb } from "@/server/db/client";
import { tenantDb } from "@/server/db/tenant";
import { hasBranding, setShopBranding } from "@/server/platform/branding";
import { onboardShop, regularizeShopOwner } from "@/server/platform/onboarding";
import { hasQueueSettings, setQueueSettings } from "@/server/platform/queue-settings";
import { findShopBySlug } from "@/server/platform/shops";

import { DEV_SHOPS } from "./dev-shops";
import { assertLocalDatabase, loadLocalEnv } from "./load-local-env";
import { printOneTimeCode } from "./one-time-code";

// Fictitious development data only (shops in scripts/dev-shops.ts). Idempotent and non-destructive:
// - missing shops are onboarded (shop + owner without password + setup code);
// - shops created before T05 without an owner get one (data preserved);
// - shops that already have an active owner are left untouched;
// - the demo catalog (scripts/catalog/<slug>.json) only goes to a shop with no published haircut.
// Codes go to this terminal only; set the password at /definir-senha.
const OPERATOR = "seed-dev (local)";

async function main(): Promise<void> {
  loadLocalEnv();
  assertLocalDatabase();
  for (const devShop of DEV_SHOPS) {
    await ensureOwner(devShop);
    // Demo identity (fictitious) only when the shop has none yet: never overwrites.
    if (!(await hasBranding(devShop.slug))) {
      const data: unknown = JSON.parse(readFileSync(`scripts/themes/${devShop.slug}.json`, "utf8"));
      const result = await setShopBranding({ slug: devShop.slug, data, operator: OPERATOR }, new Date());
      if (!result.ok) throw new Error(`${devShop.slug}: ${result.error.message}`);
      console.log(`Identidade de demonstração aplicada: ${devShop.slug}`);
    }
    // Fictitious opening hours and the 60 min "fila cheia" proposal (Jp, 21/11), only when none exist.
    if (!(await hasQueueSettings(devShop.slug))) {
      const data: unknown = JSON.parse(readFileSync(`scripts/queue/${devShop.queue}.json`, "utf8"));
      const result = await setQueueSettings({ slug: devShop.slug, data, operator: OPERATOR }, new Date());
      if (!result.ok) throw new Error(`${devShop.slug}: ${result.error.message}`);
      console.log(`Horário de demonstração (${devShop.queue}) aplicado: ${devShop.slug}`);
    }
    await ensureDemoCatalog(devShop.slug);
  }
}

/**
 * Fictitious catalog (T09) only when the shop publishes nothing yet: never
 * overwrites or deletes (legacy drafts stay), and skips if a demo slug is
 * already taken. All cuts of a shop go in one transaction.
 */
async function ensureDemoCatalog(slug: string): Promise<void> {
  const shop = await findShopBySlug(slug);
  if (!shop) throw new Error(`${slug}: barbearia não encontrada`);
  const db = tenantDb(shop.id).haircuts;
  if ((await db.countPublished()) > 0) {
    console.log(`Vitrine já tem cortes publicados: ${slug} (nada alterado)`);
    return;
  }
  const items: unknown[] = JSON.parse(readFileSync(`scripts/catalog/${slug}.json`, "utf8"));
  const taken = new Set((await db.list()).map((row) => row.slug));
  const clash = items.find((item) => typeof item === "object" && item !== null && "slug" in item && taken.has(String(item.slug)));
  if (clash) {
    console.log(`Vitrine de demonstração não aplicada: ${slug} já tem um corte com o mesmo endereço (nada alterado)`);
    return;
  }
  await getDb().transaction(async (tx) => {
    for (const item of items) {
      const result = await saveHaircut(shop.id, item, tenantDb(shop.id, tx).haircuts);
      if (!result.ok) throw new Error(`${slug}: ${result.error.message}`);
    }
  });
  console.log(`Vitrine de demonstração aplicada: ${slug} (${items.length} corte(s) fictício(s))`);
}

async function ensureOwner(devShop: (typeof DEV_SHOPS)[number]): Promise<void> {
  if (await findShopBySlug(devShop.slug)) {
    const result = await regularizeShopOwner({ slug: devShop.slug, ownerUsername: devShop.owner, operator: OPERATOR }, new Date());
    if (!result.ok) throw new Error(`${devShop.slug}: ${result.error.message}`);
    if (result.data.status === "already_has_owner") {
      console.log(`Já existe com dono ativo: ${devShop.slug}`);
      return;
    }
    console.log(`Regularizada: ${devShop.slug} recebeu o dono ${devShop.owner} (dados preservados)`);
    printOneTimeCode(`o dono de ${devShop.slug}`, result.data);
    return;
  }
  const result = await onboardShop(
    { slug: devShop.slug, name: devShop.name, ownerUsername: devShop.owner, operator: OPERATOR },
    new Date(),
  );
  if (!result.ok) throw new Error(`${devShop.slug}: ${result.error.message}`);
  const db = tenantDb(result.data.shop.id);
  for (const name of devShop.haircuts) await db.haircuts.create({ name });
  console.log(`Criada: ${devShop.slug} com ${devShop.haircuts.length} corte(s); dono: ${devShop.owner}`);
  printOneTimeCode(`o dono de ${devShop.slug}`, result.data);
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => closeDb());
