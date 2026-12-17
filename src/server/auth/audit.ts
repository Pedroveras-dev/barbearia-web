import "server-only";

import type { Executor } from "@/server/db/client";
import { auditEvents } from "@/server/db/schema";
import type { ShopId } from "@/server/db/shop-id";

export type AuditAction =
  | "shop.onboarded"
  | "shop.owner_regularized"
  | "shop.branding_updated"
  | "shop.content_updated"
  | "shop.queue_settings_updated"
  | "queue.updated"
  | "user.created"
  | "user.deactivated"
  | "user.role_changed"
  | "sessions.revoked"
  | "password_token.issued"
  | "password.set"
  | "password.recovered"
  // Owner two-step verification (item 22)
  | "second_factor.enabled"
  | "second_factor.disabled"
  | "second_factor.recovery_used"
  // T10 (target_ref "corte:<id>" / "foto:<id>" / "logo:<id>"; never personal data)
  | "haircut.created"
  | "haircut.updated"
  | "haircut.deleted"
  | "media.photo_uploaded"
  | "media.consent_registered"
  | "media.consent_revoked"
  | "media.photo_published"
  | "media.photo_unpublished"
  | "media.photo_deleted"
  | "media.logo_updated"
  | "media.logo_removed";

export type AuditEntry = {
  shopId: ShopId;
  actor: { type: "operator"; label: string } | { type: "user"; userId: string } | { type: "system" };
  action: AuditAction;
  targetUserId?: string;
  /** Non-personal reference of the affected object, e.g. "foto:<uuid>" (≤ 100 chars). */
  targetRef?: string;
  reason?: string;
  at: Date;
};

/** Append-only (UPDATE/DELETE blocked in the database). Never pass tokens, passwords or hashes. */
export async function appendAudit(db: Executor, entry: AuditEntry): Promise<void> {
  await db.insert(auditEvents).values({
    shopId: entry.shopId,
    actorType: entry.actor.type,
    actorUserId: entry.actor.type === "user" ? entry.actor.userId : null,
    actorLabel: entry.actor.type === "operator" ? entry.actor.label : null,
    action: entry.action,
    targetUserId: entry.targetUserId ?? null,
    targetRef: entry.targetRef ?? null,
    reason: entry.reason ?? null,
    createdAt: entry.at,
  });
}
