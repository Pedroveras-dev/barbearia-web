import { closeDb, getDb } from "@/server/db/client";
import { shops } from "@/server/db/schema";
import { toShopId } from "@/server/db/shop-id";
import { runShopTasks } from "@/server/payments/tasks";

import { assertLocalDatabase, loadLocalEnv } from "./load-local-env";

// Periodic tasks of the agenda and Pix (Fase 2/3), one shop at a time:
// expire unpaid holds, run due refunds, anonymize inactive customers (12 months),
// purge old raw notifications and, with --conciliar, reconcile with the provider.
// Meant to run every minute from the task runner (and daily with --conciliar).
// Local database only for now: the runner in production depends on the infrastructure (Fase 0).
async function main(): Promise<void> {
  loadLocalEnv();
  assertLocalDatabase();
  const reconcile = process.argv.includes("--conciliar");
  const now = new Date();
  const list = await getDb().select({ id: shops.id, slug: shops.slug }).from(shops);
  let problems = 0;
  for (const shop of list) {
    const run = await runShopTasks(toShopId(shop.id), now, { reconcile });
    problems += run.refunds.failed + run.divergences.length;
    const parts = [
      `expiradas ${run.expired}`,
      `reembolsos ok ${run.refunds.done} / nova tentativa ${run.refunds.retried} / falharam ${run.refunds.failed}`,
      `clientes anonimizados ${run.anonymized}`,
      `notificações apagadas ${run.eventsPurged}`,
    ];
    if (reconcile) parts.push(`divergências ${run.divergences.length}`);
    console.log(`${shop.slug}: ${parts.join("; ")}`);
  }
  if (problems > 0) process.exitCode = 1;
}

main()
  .catch((error: unknown) => {
    console.error(`Falha nas tarefas: ${error instanceof Error ? error.name : "desconhecida"}`);
    process.exitCode = 1;
  })
  .finally(() => closeDb());
