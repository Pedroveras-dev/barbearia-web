import { closeDb } from "@/server/db/client";
import { tenantDb } from "@/server/db/tenant";
import { onboardShop, regularizeShopOwner } from "@/server/platform/onboarding";
import { findShopBySlug } from "@/server/platform/shops";

import { assertLocalDatabase, loadLocalEnv } from "./load-local-env";
import { printOneTimeCode } from "./one-time-code";

// Fictitious development data only. Idempotent and non-destructive:
// - missing shops are onboarded (shop + owner without password + setup code);
// - shops created before T05 without an owner get one (data preserved);
// - shops that already have an active owner are left untouched.
// Codes go to this terminal only; set the password at /definir-senha.
const DEV_SHOPS = [
  { slug: "barbearia-a", name: "Barbearia A (fictícia)", owner: "dono-a", haircuts: ["Corte A1 (exemplo)", "Corte A2 (exemplo)"] },
  { slug: "barbearia-b", name: "Barbearia B (fictícia)", owner: "dono-b", haircuts: ["Corte B1 (exemplo)"] },
];
const OPERATOR = "seed-dev (local)";

async function main(): Promise<void> {
  loadLocalEnv();
  assertLocalDatabase();
  for (const devShop of DEV_SHOPS) {
    if (await findShopBySlug(devShop.slug)) {
      const result = await regularizeShopOwner({ slug: devShop.slug, ownerUsername: devShop.owner, operator: OPERATOR }, new Date());
      if (!result.ok) throw new Error(`${devShop.slug}: ${result.error.message}`);
      if (result.data.status === "already_has_owner") {
        console.log(`Já existe com dono ativo: ${devShop.slug}`);
        continue;
      }
      console.log(`Regularizada: ${devShop.slug} recebeu o dono ${devShop.owner} (dados preservados)`);
      printOneTimeCode(`o dono de ${devShop.slug}`, result.data);
      continue;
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
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => closeDb());
