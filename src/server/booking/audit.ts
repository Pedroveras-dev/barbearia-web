import "server-only";

import type { Executor } from "@/server/db/client";
import { auditEvents } from "@/server/db/schema";
import type { ShopId } from "@/server/db/shop-id";

/** Fase 2/3 actions of the append-only trail. Never personal data: refs are "reserva:<uuid>", "cliente:<uuid>". */
export type BookingAuditAction =
  | "agenda.settings_updated"
  | "agenda.barber_saved"
  | "agenda.service_saved"
  | "agenda.offer_saved"
  | "agenda.time_off_added"
  | "agenda.time_off_removed"
  | "agenda.tolerance_updated"
  | "booking.created"
  | "booking.cancelled"
  | "booking.expired"
  | "booking.arrived"
  | "booking.arrival_reverted"
  | "booking.started"
  | "booking.completed"
  | "booking.no_show"
  | "booking.forgiven"
  | "booking.rescheduled"
  | "walk_in.counted"
  | "walk_in.identified"
  | "queue_item.adjusted"
  | "customer.anonymized"
  | "customer.account_created"
  | "customer.password_reset_issued"
  | "customer.password_reset"
  | "payment.connected"
  | "payment.disconnected"
  | "payment.confirmed"
  | "payment.refund_requested"
  | "payment.refund_failed";

export type BookingActor = { type: "user"; userId: string } | { type: "customer" } | { type: "system"; label: string };

export async function appendBookingAudit(
  db: Executor,
  entry: { shopId: ShopId; actor: BookingActor; action: BookingAuditAction; targetRef?: string; reason?: string; at: Date },
): Promise<void> {
  await db.insert(auditEvents).values({
    shopId: entry.shopId,
    actorType: entry.actor.type === "user" ? "user" : "system",
    actorUserId: entry.actor.type === "user" ? entry.actor.userId : null,
    actorLabel: entry.actor.type === "customer" ? "cliente" : entry.actor.type === "system" ? entry.actor.label : null,
    action: entry.action,
    targetRef: entry.targetRef ?? null,
    reason: entry.reason ?? null,
    createdAt: entry.at,
  });
}
