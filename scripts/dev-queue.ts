import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";

import { closeDb } from "@/server/db/client";
import { tenantDb } from "@/server/db/tenant";
import { MAX_WAIT_MINUTES } from "@/server/queue/display-state";
import { setQueueSettings } from "@/server/platform/queue-settings";
import { findShopBySlug } from "@/server/platform/shops";

import { DEV_SHOP_SLUGS } from "./dev-shops";
import { assertLocalDatabase, loadLocalEnv } from "./load-local-env";

// Development only: puts a fictitious shop's queue in a given situation so
// the six states can be seen before T08 exists. Local database and the shops
// in scripts/dev-shops.ts only; there is no public route for this.
//
//   npm run dev:fila -- --shop barbearia-c --wait 25            espera informada agora
//   npm run dev:fila -- --shop barbearia-c --wait 25 --minutes-ago 119.5
//   npm run dev:fila -- --shop barbearia-c --paused             pausa informada agora
//   npm run dev:fila -- --shop barbearia-c --clear              apaga a informação (nunca informada)
//   npm run dev:fila -- --shop barbearia-c --hours comercial    sempre-aberta | comercial | fechada
const HOURS_PRESETS = ["sempre-aberta", "comercial", "fechada"];

async function main(): Promise<void> {
  loadLocalEnv();
  assertLocalDatabase();
  const { values } = parseArgs({
    options: {
      shop: { type: "string" },
      wait: { type: "string" },
      paused: { type: "boolean" },
      "minutes-ago": { type: "string" },
      clear: { type: "boolean" },
      hours: { type: "string" },
    },
  });
  if (!values.shop || !DEV_SHOP_SLUGS.includes(values.shop)) throw new Error(`--shop deve ser uma barbearia fictícia: ${DEV_SHOP_SLUGS.join(", ")}`);
  const shop = await findShopBySlug(values.shop);
  if (!shop) throw new Error("Barbearia fictícia não encontrada; rode npm run db:seed");
  const queue = tenantDb(shop.id).queue;

  if (values.hours !== undefined) {
    if (!HOURS_PRESETS.includes(values.hours)) throw new Error(`--hours deve ser: ${HOURS_PRESETS.join(", ")}`);
    const data: unknown = JSON.parse(readFileSync(`scripts/queue/${values.hours}.json`, "utf8"));
    const result = await setQueueSettings({ slug: shop.slug, data, operator: "dev-fila (local)" }, new Date());
    if (!result.ok) throw new Error(result.error.message);
    console.log(`${shop.slug}: horário "${values.hours}" aplicado (limite de fila cheia: 60 min).`);
  }

  if (values.clear) {
    await queue.clearStatus();
    console.log(`${shop.slug}: informação da fila apagada (aparece como "nunca informada").`);
    return;
  }
  if (values.wait === undefined && !values.paused) return;

  const minutesAgo = Number(values["minutes-ago"] ?? "0");
  if (!Number.isFinite(minutesAgo) || minutesAgo < 0 || minutesAgo > 10_000) throw new Error("--minutes-ago: de 0 a 10000");
  const wait = values.paused ? null : Number(values.wait);
  if (wait !== null && (!Number.isInteger(wait) || wait < 0 || wait > MAX_WAIT_MINUTES)) throw new Error(`--wait: inteiro de 0 a ${MAX_WAIT_MINUTES}`);
  const updatedAt = new Date(Date.now() - Math.round(minutesAgo * 60_000));
  await queue.saveStatus({ waitMinutes: wait, paused: Boolean(values.paused), updatedAt });
  const what = values.paused ? "pausa" : `espera de ${wait} min`;
  console.log(`${shop.slug}: ${what}, informada há ${minutesAgo} min (${updatedAt.toISOString()}).`);
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  })
  .finally(() => closeDb());
