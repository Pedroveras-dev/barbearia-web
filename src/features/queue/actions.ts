"use server";

import { requireActionSession } from "@/features/auth";
import { logger } from "@/lib/logger";
import { reportQueue } from "@/server/queue/report";

import { parseQueueForm, type QueueActionResult } from "./contracts";
import { toPanelDto } from "./server/panel-queue";

const INVALID = { ok: false as const, error: { code: "invalid_input", message: "Informe a espera em minutos inteiros, de 0 a 720." } };
const FAILED = { ok: false as const, error: { code: "unavailable", message: "Não foi possível salvar agora. Nada foi alterado; tente de novo." } };

/**
 * Panel update of the queue (owner or barber of the shop). Origin, host shop
 * and session are checked here; role, revision and audit inside the
 * transaction (server/queue/report.ts). The instant is this server's clock.
 */
export async function reportQueueAction(_prev: QueueActionResult, formData: FormData): Promise<QueueActionResult> {
  const session = await requireActionSession();
  if ("ok" in session) return session;
  const parsed = parseQueueForm(Object.fromEntries(formData));
  if (!parsed) return INVALID;
  const now = new Date();
  try {
    const result = await reportQueue(session, parsed.input, parsed.expectedRevision, now);
    return result.ok ? { ok: true, data: toPanelDto(result.data, now) } : result;
  } catch (error) {
    logger.error({ area: "fila", acao: "atualizar", erro: error instanceof Error ? error.name : "desconhecido" }, "falha ao salvar a fila");
    return FAILED;
  }
}
