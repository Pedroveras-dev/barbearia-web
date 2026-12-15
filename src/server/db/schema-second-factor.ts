import { sql } from "drizzle-orm";
import { bigint, check, foreignKey, index, integer, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";

import { users } from "./schema";

// Owner two-step verification (guide Fase 3, item 22). Auth tables, like
// `sessions`: every query filters by shop_id explicitly (no RLS yet, P-T03).
const tstz = (name: string) => timestamp(name, { withTimezone: true });

/**
 * One authenticator app per user. The secret is encrypted (AES-256-GCM, bound
 * to shop and user); `enabled_at` null = enrollment started, not confirmed.
 * `last_step` makes each code usable once.
 */
export const userSecondFactors = pgTable(
  "user_second_factors",
  {
    userId: uuid("user_id").primaryKey(),
    shopId: uuid("shop_id").notNull(),
    secretEnc: text("secret_enc").notNull(),
    enabledAt: tstz("enabled_at"),
    lastStep: bigint("last_step", { mode: "number" }),
    createdAt: tstz("created_at").notNull(),
  },
  (t) => [foreignKey({ columns: [t.userId, t.shopId], foreignColumns: [users.id, users.shopId] }).onDelete("cascade")],
);

/** Recovery codes: only the SHA-256 is kept; each one works once. */
export const secondFactorRecoveryCodes = pgTable(
  "second_factor_recovery_codes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    shopId: uuid("shop_id").notNull(),
    userId: uuid("user_id").notNull(),
    codeHash: text("code_hash").notNull(),
    usedAt: tstz("used_at"),
  },
  (t) => [
    foreignKey({ columns: [t.userId, t.shopId], foreignColumns: [users.id, users.shopId] }).onDelete("cascade"),
    unique("second_factor_recovery_codes_key").on(t.userId, t.codeHash),
  ],
);

/**
 * Password accepted, code still missing: a short-lived challenge carried by a
 * host-only cookie (only its SHA-256 here). Limited tries; consumed once.
 */
export const loginChallenges = pgTable(
  "login_challenges",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    shopId: uuid("shop_id").notNull(),
    userId: uuid("user_id").notNull(),
    tokenHash: text("token_hash").notNull(),
    attempts: integer("attempts").notNull().default(0),
    expiresAt: tstz("expires_at").notNull(),
    consumedAt: tstz("consumed_at"),
    createdAt: tstz("created_at").notNull(),
  },
  (t) => [
    foreignKey({ columns: [t.userId, t.shopId], foreignColumns: [users.id, users.shopId] }).onDelete("cascade"),
    unique("login_challenges_token_key").on(t.tokenHash),
    index("login_challenges_expiry_idx").on(t.expiresAt),
    check("login_challenges_attempts", sql`${t.attempts} >= 0`),
  ],
);
