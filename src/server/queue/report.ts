import "server-only";

import { calculatedWaitNow } from "@/server/agenda/public-wait";
import { appendAudit } from "@/server/auth/audit";
import { withStaffLock } from "@/server/auth/staff";
import { fail, type AuthSession, type Result } from "@/server/auth/types";
import type { ShopId } from "@/server/db/shop-id";
import { tenantDb, type StoredQueueStatus } from "@/server/db/tenant";
import { invalidateQueueData } from "@/server/protection/public-reads";

import { evaluateQueue, isReminderDue, MAX_WAIT_MINUTES, type QueueView } from "./display-state";
import { usesCalculatedWait, withCalculatedWait } from "./effective-report";
import { resolveQueueSettings } from "./opening-hours";

/** What a person may report from the panel. Derived states (normal/full, stale, closed) are never chosen directly. */
export type QueueReportInput = { kind: "wait"; waitMinutes: number } | { kind: "pause" };
export type ReportError = "forbidden" | "invalid_input" | "not_configured" | "conflict";

/** Private panel view: the saved report (with its revision) and what the public sees now. */
export type PanelQueue = {
  configured: boolean;
  saved: StoredQueueStatus | null;
  revision: number;
  view: QueueView | null;
  /** The agenda gives an estimate now, and whether the public view uses it (a pause wins, D-J18). */
  calculatedNow: boolean;
  calculatedInUse: boolean;
  reminderDue: boolean;
};

const MESSAGES: Record<Exclude<ReportError, "forbidden">, string> = {
  invalid_input: `Informe a espera em minutos inteiros, de 0 a ${MAX_WAIT_MINUTES}.`,
  not_configured: "A fila desta barbearia ainda não tem horário e limite configurados pela equipe da plataforma. Nada foi salvo.",
  conflict: "A fila foi atualizada em outra tela enquanto você editava. Nada foi salvo: confira a situação atual e confirme de novo.",
};

/** Read-only: opening the panel, polling or showing the reminder never renews the report. */
export async function loadPanelQueue(shopId: ShopId, now: Date): Promise<PanelQueue> {
  const queue = tenantDb(shopId).queue;
  const settings = resolveQueueSettings(await queue.getSettings());
  const saved = await queue.getStatus();
  if (!settings) return { configured: false, saved, revision: saved?.revision ?? 0, view: null, calculatedNow: false, calculatedInUse: false, reminderDue: false };
  // The same rule as the public thermometer: the panel must show what the site shows.
  const calculated = await calculatedWaitNow(shopId, now);
  const input = { settings, report: withCalculatedWait(saved, calculated, now), now };
  return {
    configured: true,
    saved,
    revision: saved?.revision ?? 0,
    view: evaluateQueue(input),
    calculatedNow: calculated !== null,
    calculatedInUse: usesCalculatedWait(saved, calculated),
    reminderDue: isReminderDue(input),
  };
}

/**
 * The only way a report is renewed: an explicit, authorized, persisted update.
 * The shop and the actor come from the validated session; the instant is the
 * server clock (`now`). In one transaction: the shop row is locked, the
 * actor's role and active flag are re-read, the write is conditioned on the
 * revision the person saw, and the audit entry is appended.
 */
export async function reportQueue(
  actor: AuthSession,
  input: QueueReportInput,
  expectedRevision: number,
  now: Date,
): Promise<Result<PanelQueue, ReportError>> {
  if (!Number.isInteger(expectedRevision) || expectedRevision < 0) return fail("invalid_input", MESSAGES.invalid_input);
  if (input.kind === "wait" && !(Number.isInteger(input.waitMinutes) && input.waitMinutes >= 0 && input.waitMinutes <= MAX_WAIT_MINUTES)) {
    return fail("invalid_input", MESSAGES.invalid_input);
  }

  const outcome = await withStaffLock(actor, "queue.operate", async (tx) => {
    const queue = tenantDb(actor.shopId, tx).queue;
    if (!resolveQueueSettings(await queue.getSettings())) return "not_configured" as const;
    const values = input.kind === "pause" ? { waitMinutes: null, paused: true, updatedAt: now } : { waitMinutes: input.waitMinutes, paused: false, updatedAt: now };
    if ((await queue.saveStatusIfRevision(values, expectedRevision)) === null) return "conflict" as const;
    await appendAudit(tx, { shopId: actor.shopId, actor: { type: "user", userId: actor.userId }, action: "queue.updated", reason: describe(input), at: now });
    return "saved" as const;
  });

  if (!outcome.ok) return fail("forbidden", outcome.error.message);
  // The public cache (audit plan C1.1) must not hide what the barber just saved.
  if (outcome.data === "saved") invalidateQueueData(actor.shopId);
  if (outcome.data !== "saved") return fail(outcome.data, MESSAGES[outcome.data]);
  return { ok: true, data: await loadPanelQueue(actor.shopId, now) };
}

/** Change recorded in the audit trail (no personal data). */
function describe(input: QueueReportInput): string {
  return input.kind === "pause" ? "pausa" : `espera ${input.waitMinutes} min`;
}
