import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";

import { closeDb } from "@/server/db/client";
import { setShopBranding } from "@/server/platform/branding";

import { loadLocalEnv } from "./load-local-env";

// Shop identity (procedure in docs/claude/DESIGN.md):
// npm run shop:branding -- --shop minha-barbearia --file identidade.json --operator "Nome"
async function main(): Promise<void> {
  loadLocalEnv();
  const { values } = parseArgs({ options: { shop: { type: "string" }, file: { type: "string" }, operator: { type: "string" } } });
  if (!values.file) throw new Error("--file é obrigatório");
  const data: unknown = JSON.parse(readFileSync(values.file, "utf8"));
  const result = await setShopBranding({ slug: values.shop, data, operator: values.operator }, new Date());
  if (!result.ok) {
    console.error(`Falha (${result.error.code}): ${result.error.message}`);
    process.exitCode = 1;
    return;
  }
  console.log(`Identidade aplicada a ${values.shop}.`);
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => closeDb());
