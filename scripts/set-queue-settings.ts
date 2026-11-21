import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";

import { closeDb } from "@/server/db/client";
import { setQueueSettings } from "@/server/platform/queue-settings";

import { loadLocalEnv } from "./load-local-env";

// Queue thermometer settings of a shop (weekly hours + "fila cheia" threshold):
// npm run shop:queue-settings -- --shop minha-barbearia --file horario.json --operator "Nome"
// Format and examples: scripts/queue/*.json; procedure in docs/claude/FILA.md.
async function main(): Promise<void> {
  loadLocalEnv();
  const { values } = parseArgs({ options: { shop: { type: "string" }, file: { type: "string" }, operator: { type: "string" } } });
  if (!values.file) throw new Error("--file é obrigatório");
  const data: unknown = JSON.parse(readFileSync(values.file, "utf8"));
  const result = await setQueueSettings({ slug: values.shop, data, operator: values.operator }, new Date());
  if (!result.ok) {
    console.error(`Falha (${result.error.code}): ${result.error.message}`);
    process.exitCode = 1;
    return;
  }
  console.log(`Horário e limite da fila aplicados a ${values.shop}.`);
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => closeDb());
