import { closeDb } from "@/server/db/client";
import { runMediaCleanup } from "@/server/media/cleanup";

import { assertLocalDatabase, loadLocalEnv } from "./load-local-env";

// Removes stored objects that must not stay (docs/claude/MIDIA.md §4): due
// "remove" rows and "pending" rows older than their grace period.
// Local database only for now; the periodic run in production is pending (Fase 0/2).
async function main(): Promise<void> {
  loadLocalEnv();
  assertLocalDatabase();
  const report = await runMediaCleanup({ now: new Date() });
  if (report.unconfigured) {
    console.log("Armazenamento de mídia não configurado (MEDIA_STORAGE): nada a limpar.");
    return;
  }
  console.log(`Objetos removidos: ${report.removed}; falhas (ficam para a próxima execução): ${report.failed}; ignorados por ainda estarem em uso: ${report.skippedReferenced}`);
  if (report.failed > 0) process.exitCode = 1;
}

main()
  .catch((error: unknown) => {
    console.error(`Falha na limpeza de mídia: ${error instanceof Error ? error.name : "desconhecida"}`);
    process.exitCode = 1;
  })
  .finally(() => closeDb());
