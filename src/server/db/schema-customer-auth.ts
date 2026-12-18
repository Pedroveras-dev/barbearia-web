import { sql } from "drizzle-orm";
import { check, foreignKey, index, integer, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { customers } from "./schema-agenda";

// Customer accounts (Jp, 17/12/2026: phone and password; an account is
// required to book). Tenant tables with row level security (migration 0016),
// reached only through withShopRls. Each shop has its own accounts: the
// session cookie is host-only, like the staff one.
const tstz = (name: string) => timestamp(name, { withTimezone: true });

/**
 * The password of one customer of one shop (the phone lives in `customers`).
 * `reset_*`: a one-time code the owner gives the customer who forgot the
 * password (no e-mail or SMS yet); only its SHA-256 is kept, with few tries.
 */
export const customerAccounts = pgTable(
  "customer_accounts",
  {
    customerId: uuid("customer_id").primaryKey(),
    shopId: uuid("shop_id").notNull(),
    passwordHash: text("password_hash").notNull(),
    createdAt: tstz("created_at").notNull(),
    passwordChangedAt: tstz("password_changed_at").notNull(),
    resetCodeHash: text("reset_code_hash"),
    resetExpiresAt: tstz("reset_expires_at"),
    resetAttempts: integer("reset_attempts").notNull().default(0),
  },
  (t) => [
    foreignKey({ columns: [t.customerId, t.shopId], foreignColumns: [customers.id, customers.shopId] }).onDelete("cascade"),
    check("customer_accounts_reset_pair", sql`(${t.resetCodeHash} IS NULL) = (${t.resetExpiresAt} IS NULL)`),
  ],
);

/** Signed-in devices. Only the SHA-256 of the cookie token is stored. */
export const customerSessions = pgTable(
  "customer_sessions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    shopId: uuid("shop_id").notNull(),
    customerId: uuid("customer_id").notNull(),
    tokenHash: text("token_hash").notNull(),
    createdAt: tstz("created_at").notNull(),
    expiresAt: tstz("expires_at").notNull(),
    revokedAt: tstz("revoked_at"),
  },
  (t) => [
    foreignKey({ columns: [t.customerId, t.shopId], foreignColumns: [customers.id, customers.shopId] }).onDelete("cascade"),
    uniqueIndex("customer_sessions_token_key").on(t.tokenHash),
    index("customer_sessions_customer_idx").on(t.shopId, t.customerId),
  ],
);

export type CustomerAccount = typeof customerAccounts.$inferSelect;
