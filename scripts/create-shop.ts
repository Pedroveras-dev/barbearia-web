import { parseArgs } from "node:util";

import { closeDb } from "@/server/db/client";
import { createShop } from "@/server/platform/shops";

import { loadLocalEnv } from "./load-local-env";

// Manual onboarding (guide step 1.1): npm run shop:create -- --slug minha-barbearia --name "Minha Barbearia"
async function main(): Promise<void> {
  loadLocalEnv();
  const { values } = parseArgs({ options: { slug: { type: "string" }, name: { type: "string" } } });
  const result = await createShop({ slug: values.slug, name: values.name });
  if (!result.ok) {
    console.error(`Falha (${result.error.code}): ${result.error.message}`);
    process.exitCode = 1;
    return;
  }
  console.log(`Barbearia criada: ${result.data.slug} (${result.data.id})`);
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => closeDb());
