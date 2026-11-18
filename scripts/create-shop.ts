import { parseArgs } from "node:util";

import { closeDb } from "@/server/db/client";
import { onboardShop } from "@/server/platform/onboarding";

import { loadLocalEnv } from "./load-local-env";
import { printOneTimeCode } from "./one-time-code";

// Technical onboarding (guide 1.1):
// npm run shop:create -- --slug minha-barbearia --name "Minha Barbearia" --owner dono --operator "Nome do operador"
async function main(): Promise<void> {
  loadLocalEnv();
  const { values } = parseArgs({
    options: {
      slug: { type: "string" },
      name: { type: "string" },
      owner: { type: "string" },
      operator: { type: "string" },
    },
  });
  const result = await onboardShop(
    { slug: values.slug, name: values.name, ownerUsername: values.owner, operator: values.operator },
    new Date(),
  );
  if (!result.ok) {
    console.error(`Falha (${result.error.code}): ${result.error.message}`);
    process.exitCode = 1;
    return;
  }
  console.log(`Barbearia criada: ${result.data.shop.slug} (${result.data.shop.id}); dono: ${result.data.ownerUsername}`);
  printOneTimeCode("definir a senha do dono", result.data);
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => closeDb());
