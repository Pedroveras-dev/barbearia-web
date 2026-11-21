import { readFileSync } from "node:fs";

import { closeDb } from "@/server/db/client";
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
// - shops that already have an active owner are left untouched.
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
  }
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
