import { sql } from "drizzle-orm";
import { check, foreignKey, index, integer, pgTable, text, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { mediaAssets, shops, users } from "./schema";

// T10 media tables that only the media store uses (split from schema.ts for size).

/**
 * Authorization to show one photo on this shop's showcase (A06, Jp 22/11):
 * registered and revoked by the owner only; stores who registered it, when,
 * the fixed scope and a short reference to the signed term — never the
 * client's name or phone. Rows are never deleted and only the revocation
 * fields can be filled once (trigger). At most one active consent per photo.
 */
export const photoConsents = pgTable(
  "photo_consents",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    shopId: uuid("shop_id").notNull(),
    mediaId: uuid("media_id").notNull(),
    scope: text("scope", { enum: ["showcase"] }).notNull(),
    reference: text("reference").notNull(),
    registeredBy: uuid("registered_by").notNull(),
    registeredAt: timestamp("registered_at", { withTimezone: true }).notNull(),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    revokedBy: uuid("revoked_by"),
    revokeReason: text("revoke_reason"),
  },
  (table) => [
    foreignKey({ columns: [table.mediaId, table.shopId], foreignColumns: [mediaAssets.id, mediaAssets.shopId] }).onDelete("restrict"),
    foreignKey({ columns: [table.registeredBy, table.shopId], foreignColumns: [users.id, users.shopId] }).onDelete("restrict"),
    foreignKey({ columns: [table.revokedBy, table.shopId], foreignColumns: [users.id, users.shopId] }).onDelete("restrict"),
    uniqueIndex("photo_consents_one_active").on(table.mediaId).where(sql`${table.revokedAt} IS NULL`),
    check("photo_consents_scope_check", sql`${table.scope} = 'showcase'`),
    check("photo_consents_reference_length", sql`char_length(${table.reference}) BETWEEN 1 AND 120`),
    check("photo_consents_revocation", sql`(${table.revokedAt} IS NULL) = (${table.revokedBy} IS NULL) AND (${table.revokedAt} IS NOT NULL OR ${table.revokeReason} IS NULL)`),
    check("photo_consents_reason_length", sql`${table.revokeReason} IS NULL OR char_length(${table.revokeReason}) BETWEEN 1 AND 200`),
  ],
);

/**
 * Storage objects that may exist but must not stay (outbox). A row is written
 * BEFORE an object is stored ("pending", with a grace period) and removed in
 * the same transaction that starts referencing the object; a row is also
 * written in the transaction that stops referencing an object ("remove",
 * immediate). The cleanup deletes the object (idempotent) and then the row,
 * so an interruption at any point leaves at most a row to retry.
 */
export const mediaObjectCleanup = pgTable(
  "media_object_cleanup",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    shopId: uuid("shop_id")
      .notNull()
      .references(() => shops.id, { onDelete: "restrict" }),
    bucket: text("bucket", { enum: ["private", "public"] }).notNull(),
    objectKey: text("object_key").notNull(),
    reason: text("reason", { enum: ["pending", "remove"] }).notNull(),
    notBefore: timestamp("not_before", { withTimezone: true }).notNull(),
    attempts: integer("attempts").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    index("media_object_cleanup_due_idx").on(table.notBefore),
    check("media_object_cleanup_bucket_check", sql`${table.bucket} IN ('private', 'public')`),
    check("media_object_cleanup_reason_check", sql`${table.reason} IN ('pending', 'remove')`),
    check("media_object_cleanup_prefix", sql`starts_with(${table.objectKey}, 'shops/' || ${table.shopId}::text || '/')`),
  ],
);

export type PhotoConsent = typeof photoConsents.$inferSelect;
