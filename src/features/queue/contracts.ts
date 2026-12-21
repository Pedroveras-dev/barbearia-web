import { z } from "zod";

import type { QueueReportInput } from "@/server/queue/report";

import type { PublicQueueView } from "./types";

/**
 * Panel form contract. Only three actions exist: save a wait (also used to
 * resume after a pause), confirm "Sem fila" (wait 0) and pause. Normal/full,
 * stale and closed are derived by the T07 rule and can never be chosen. Any
 * other field (shopId, role, user, time) is dropped: those come from the server.
 */
const queueFormSchema = z.object({
  acao: z.enum(["salvar", "sem-fila", "pausar"]),
  espera: z.string().max(10).optional(),
  revisao: z.string().regex(/^\d{1,9}$/),
});

export function parseQueueForm(raw: unknown): { input: QueueReportInput; expectedRevision: number } | null {
  const parsed = queueFormSchema.safeParse(raw);
  if (!parsed.success) return null;
  const expectedRevision = Number(parsed.data.revisao);
  if (parsed.data.acao === "pausar") return { input: { kind: "pause" }, expectedRevision };
  if (parsed.data.acao === "sem-fila") return { input: { kind: "wait", waitMinutes: 0 }, expectedRevision };
  const wait = parsed.data.espera?.trim() ?? "";
  if (!/^\d{1,3}$/.test(wait)) return null;
  return { input: { kind: "wait", waitMinutes: Number(wait) }, expectedRevision };
}

/** Private panel data sent to the owner/barber (never to the public endpoint). */
export type PanelQueueDto = {
  configured: boolean;
  saved: { waitMinutes: number | null; paused: boolean; updatedAt: string; revision: number } | null;
  revision: number;
  /** What the site shows now (the same rule as the public thermometer). */
  view: PublicQueueView | null;
  /** The agenda gives an estimate now: the site uses it instead of the typed wait, unless paused. */
  calculatedNow: boolean;
  reminderDue: boolean;
  /** When the 60 min reminder becomes due for the saved report (ISO), if any. */
  reminderAt: string | null;
  serverNow: string;
};

export type QueueActionResult = { ok: true; data: PanelQueueDto } | { ok: false; error: { code: string; message: string } } | null;
