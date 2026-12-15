import { sql } from "drizzle-orm";
import { check, foreignKey, index, integer, jsonb, pgTable, text, timestamp, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { bookings } from "./schema-agenda";
import { shops, users } from "./schema";

// Fase 3 Pix tables (tenant tables; row level security in migration 0012).
const tstz = (name: string) => timestamp(name, { withTimezone: true });

/**
 * The shop's own payment account, connected by OAuth (the platform never
 * holds the money). Tokens are encrypted with AES-256-GCM (server/payments/crypto.ts)
 * and never leave the server. One active connection per shop.
 */
export const paymentAccounts = pgTable(
  "payment_accounts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    shopId: uuid("shop_id")
      .notNull()
      .references(() => shops.id, { onDelete: "restrict" }),
    provider: text("provider").notNull(),
    providerUserId: text("provider_user_id").notNull(),
    liveMode: text("live_mode").notNull(),
    accessTokenEnc: text("access_token_enc").notNull(),
    refreshTokenEnc: text("refresh_token_enc"),
    expiresAt: tstz("expires_at").notNull(),
    connectedBy: uuid("connected_by").notNull(),
    connectedAt: tstz("connected_at").notNull(),
    disconnectedAt: tstz("disconnected_at"),
  },
  (t) => [
    foreignKey({ columns: [t.connectedBy, t.shopId], foreignColumns: [users.id, users.shopId] }).onDelete("restrict"),
    uniqueIndex("payment_accounts_one_active").on(t.shopId).where(sql`${t.disconnectedAt} IS NULL`),
    check("payment_accounts_provider_check", sql`${t.provider} IN ('mercado_pago')`),
    check("payment_accounts_mode_check", sql`${t.liveMode} IN ('sandbox', 'live')`),
  ],
);

/**
 * One Pix charge of a booking deposit. `provider_payment_id` is unique per
 * provider: a duplicated webhook can never create a second confirmation.
 * Refund status is never silent (guide 3.10): pending → done | failed.
 */
export const payments = pgTable(
  "payments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    shopId: uuid("shop_id").notNull(),
    bookingId: uuid("booking_id").notNull(),
    provider: text("provider").notNull(),
    providerPaymentId: text("provider_payment_id"),
    idempotencyKey: text("idempotency_key").notNull(),
    amountCents: integer("amount_cents").notNull(),
    status: text("status").notNull(),
    qrCode: text("qr_code"),
    expiresAt: tstz("expires_at").notNull(),
    paidAt: tstz("paid_at"),
    refundStatus: text("refund_status"),
    refundCents: integer("refund_cents"),
    refundAttempts: integer("refund_attempts").notNull().default(0),
    refundNextAttemptAt: tstz("refund_next_attempt_at"),
    createdAt: tstz("created_at").notNull(),
    updatedAt: tstz("updated_at").notNull(),
  },
  (t) => [
    foreignKey({ columns: [t.bookingId, t.shopId], foreignColumns: [bookings.id, bookings.shopId] }).onDelete("restrict"),
    unique("payments_id_shop_key").on(t.id, t.shopId),
    unique("payments_provider_id_key").on(t.provider, t.providerPaymentId),
    unique("payments_idempotency_key").on(t.idempotencyKey),
    index("payments_booking_idx").on(t.shopId, t.bookingId),
    index("payments_refund_due_idx").on(t.refundStatus, t.refundNextAttemptAt),
    check("payments_status_check", sql`${t.status} IN ('pending', 'approved', 'expired', 'cancelled', 'rejected')`),
    check("payments_refund_check", sql`${t.refundStatus} IS NULL OR ${t.refundStatus} IN ('pending', 'done', 'failed')`),
    check("payments_amounts", sql`${t.amountCents} > 0 AND (${t.refundCents} IS NULL OR ${t.refundCents} BETWEEN 0 AND ${t.amountCents})`),
  ],
);

/**
 * Raw provider notifications, restricted: never logged, kept only for
 * deduplication and evidence, deleted after the retention period
 * (server/payments/retention.ts). The body is NOT trusted: the payment is
 * always re-read from the provider.
 */
export const paymentEvents = pgTable(
  "payment_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    shopId: uuid("shop_id").notNull(),
    provider: text("provider").notNull(),
    dedupeKey: text("dedupe_key").notNull(),
    resourceId: text("resource_id").notNull(),
    payload: jsonb("payload").notNull(),
    receivedAt: tstz("received_at").notNull(),
    processedAt: tstz("processed_at"),
    outcome: text("outcome"),
  },
  (t) => [
    foreignKey({ columns: [t.shopId], foreignColumns: [shops.id] }).onDelete("restrict"),
    unique("payment_events_dedupe_key").on(t.provider, t.dedupeKey),
    index("payment_events_received_idx").on(t.receivedAt),
  ],
);

export type PaymentAccount = typeof paymentAccounts.$inferSelect;
export type Payment = typeof payments.$inferSelect;
