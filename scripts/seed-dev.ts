import { closeDb } from "@/server/db/client";
import { createShop, findShopBySlug } from "@/server/platform/shops";
import { tenantDb } from "@/server/db/tenant";

import { loadLocalEnv } from "./load-local-env";

// Fictitious development data only. Idempotent: existing shops are left untouched.
const DEV_SHOPS = [
  { slug: "barbearia-a", name: "Barbearia A (fictícia)", haircuts: ["Corte A1 (exemplo)", "Corte A2 (exemplo)"] },
  { slug: "barbearia-b", name: "Barbearia B (fictícia)", haircuts: ["Corte B1 (exemplo)"] },
];

async function main(): Promise<void> {
  loadLocalEnv();
  for (const devShop of DEV_SHOPS) {
    if (await findShopBySlug(devShop.slug)) {
      console.log(`Já existe: ${devShop.slug}`);
      continue;
    }
    const result = await createShop({ slug: devShop.slug, name: devShop.name });
    if (!result.ok) throw new Error(`${devShop.slug}: ${result.error.message}`);
    const db = tenantDb(result.data.id);
    for (const name of devShop.haircuts) await db.haircuts.create({ name });
    console.log(`Criada: ${devShop.slug} com ${devShop.haircuts.length} corte(s)`);
  }
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => closeDb());
