import { closeDb } from "@/server/db/client";
import { tenantDb } from "@/server/db/tenant";
import { onboardShop } from "@/server/platform/onboarding";
import { findShopBySlug } from "@/server/platform/shops";

import { loadLocalEnv } from "./load-local-env";
import { printOneTimeCode } from "./one-time-code";

// Fictitious development data only. Idempotent: existing shops are left untouched.
// Owners start without a password; set it at /definir-senha with the printed code.
const DEV_SHOPS = [
  { slug: "barbearia-a", name: "Barbearia A (fictícia)", owner: "dono-a", haircuts: ["Corte A1 (exemplo)", "Corte A2 (exemplo)"] },
  { slug: "barbearia-b", name: "Barbearia B (fictícia)", owner: "dono-b", haircuts: ["Corte B1 (exemplo)"] },
];

async function main(): Promise<void> {
  loadLocalEnv();
  for (const devShop of DEV_SHOPS) {
    if (await findShopBySlug(devShop.slug)) {
      console.log(`Já existe: ${devShop.slug}`);
      continue;
    }
    const result = await onboardShop(
      { slug: devShop.slug, name: devShop.name, ownerUsername: devShop.owner, operator: "seed-dev (local)" },
      new Date(),
    );
    if (!result.ok) throw new Error(`${devShop.slug}: ${result.error.message}`);
    const db = tenantDb(result.data.shop.id);
    for (const name of devShop.haircuts) await db.haircuts.create({ name });
    console.log(`Criada: ${devShop.slug} com ${devShop.haircuts.length} corte(s); dono: ${devShop.owner}`);
    printOneTimeCode(`o dono de ${devShop.slug}`, result.data);
  }
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => closeDb());
