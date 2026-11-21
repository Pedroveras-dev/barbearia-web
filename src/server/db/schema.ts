import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

/**
 * Platform table: one row per barbershop (tenant). It is the only business
 * table without `shop_id`; it is accessed exclusively through `server/platform`.
 */
export const shops = pgTable("shops", {
  id: uuid("id").primaryKey().defaultRandom(),
  slug: text("slug").notNull().unique(),
  name: text("name").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/**
 * Tenant table. Every query must go through `tenantDb(shopId)`.
 * Product fields beyond `name` are pending the source documents (A01).
 */
export const haircuts = pgTable(
  "haircuts",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    shopId: uuid("shop_id")
      .notNull()
      .references(() => shops.id, { onDelete: "restrict" }),
    name: text("name").notNull(),
    // T09 catalog (features/haircuts/contracts.ts): slug unique per shop; free category per shop
    // (label + slug kept together); only "published" is public; manual position, ties by name.
    slug: text("slug").notNull(),
    description: text("description"),
    categoryLabel: text("category_label"),
    categorySlug: text("category_slug"),
    status: text("status", { enum: ["draft", "published"] }).notNull().default("draft"),
    position: integer("position").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    index("haircuts_shop_id_idx").on(table.shopId),
    unique("haircuts_shop_slug_key").on(table.shopId, table.slug),
    unique("haircuts_id_shop_key").on(table.id, table.shopId),
    index("haircuts_public_idx").on(table.shopId, table.status, table.position),
    check("haircuts_status_check", sql`${table.status} IN ('draft', 'published')`),
    check("haircuts_category_pair", sql`(${table.categoryLabel} IS NULL) = (${table.categorySlug} IS NULL)`),
    check("haircuts_position_range", sql`${table.position} BETWEEN 0 AND 9999`),
  ],
);

/**
 * Photos of a haircut (tenant table). T09: only identified demonstration
 * assets ("demo:<name>"); authorized uploads, private originals and consent
 * are T10. At most one photo per kind; the composite key keeps the photo in
 * the same shop as its haircut.
 */
export const haircutPhotos = pgTable(
  "haircut_photos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    shopId: uuid("shop_id").notNull(),
    haircutId: uuid("haircut_id").notNull(),
    kind: text("kind", { enum: ["cover", "before", "after"] }).notNull(),
    asset: text("asset").notNull(),
    alt: text("alt").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [
    foreignKey({ columns: [table.haircutId, table.shopId], foreignColumns: [haircuts.id, haircuts.shopId] }).onDelete("cascade"),
    unique("haircut_photos_kind_key").on(table.haircutId, table.kind),
    check("haircut_photos_kind_check", sql`${table.kind} IN ('cover', 'before', 'after')`),
    check("haircut_photos_demo_asset", sql`${table.asset} ~ '^demo:[a-z0-9-]{1,64}$'`),
  ],
);


const timestamptz = (name: string) => timestamp(name, { withTimezone: true });

/**
 * Shop staff (tenant table). The username is unique within a shop only, so the
 * same identifier can exist in different shops. `password_hash` is null until
 * the user sets a password with a one-time code (onboarding or recovery).
 */
export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    shopId: uuid("shop_id")
      .notNull()
      .references(() => shops.id, { onDelete: "restrict" }),
    username: text("username").notNull(),
    passwordHash: text("password_hash"),
    role: text("role", { enum: ["owner", "barber"] }).notNull(),
    active: boolean("active").notNull().default(true),
    passwordChangedAt: timestamptz("password_changed_at"),
    deactivatedAt: timestamptz("deactivated_at"),
    createdAt: timestamptz("created_at").notNull().defaultNow(),
    updatedAt: timestamptz("updated_at").notNull().defaultNow(),
  },
  (table) => [
    unique("users_shop_username_key").on(table.shopId, table.username),
    // Target of the composite foreign keys: a session/code can only point to a user of the same shop.
    unique("users_id_shop_key").on(table.id, table.shopId),
    check("users_role_check", sql`${table.role} in ('owner', 'barber')`),
  ],
);

/** Server-side sessions. `id` is the SHA-256 of the cookie token; the token itself is never stored. */
export const sessions = pgTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    shopId: uuid("shop_id").notNull(),
    userId: uuid("user_id").notNull(),
    createdAt: timestamptz("created_at").notNull(),
    lastSeenAt: timestamptz("last_seen_at").notNull(),
    revokedAt: timestamptz("revoked_at"),
    revokedReason: text("revoked_reason"),
  },
  (table) => [
    foreignKey({ columns: [table.userId, table.shopId], foreignColumns: [users.id, users.shopId] }).onDelete("cascade"),
    index("sessions_user_idx").on(table.userId),
  ],
);

/** Login attempt counters per (shop, normalized identifier), shared by all processes. */
export const loginThrottles = pgTable(
  "login_throttles",
  {
    shopId: uuid("shop_id")
      .notNull()
      .references(() => shops.id, { onDelete: "cascade" }),
    username: text("username").notNull(),
    failures: integer("failures").notNull(),
    windowStartedAt: timestamptz("window_started_at").notNull(),
    lockedUntil: timestamptz("locked_until"),
  },
  (table) => [primaryKey({ columns: [table.shopId, table.username] })],
);

/** One-time codes to set a password (onboarding) or recover access. Only the hash is stored. */
export const passwordTokens = pgTable(
  "password_tokens",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    shopId: uuid("shop_id").notNull(),
    userId: uuid("user_id").notNull(),
    tokenHash: text("token_hash").notNull().unique(),
    purpose: text("purpose", { enum: ["setup", "recovery"] }).notNull(),
    expiresAt: timestamptz("expires_at").notNull(),
    consumedAt: timestamptz("consumed_at"),
    revokedAt: timestamptz("revoked_at"),
    createdAt: timestamptz("created_at").notNull(),
  },
  (table) => [
    foreignKey({ columns: [table.userId, table.shopId], foreignColumns: [users.id, users.shopId] }).onDelete("cascade"),
    check("password_tokens_purpose_check", sql`${table.purpose} in ('setup', 'recovery')`),
    index("password_tokens_user_idx").on(table.userId),
  ],
);

/** Append-only trail of sensitive actions (UPDATE/DELETE blocked by trigger). Never holds secrets. */
export const auditEvents = pgTable(
  "audit_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    shopId: uuid("shop_id")
      .notNull()
      .references(() => shops.id, { onDelete: "restrict" }),
    actorType: text("actor_type", { enum: ["operator", "user", "system"] }).notNull(),
    actorUserId: uuid("actor_user_id"),
    actorLabel: text("actor_label"),
    action: text("action").notNull(),
    targetUserId: uuid("target_user_id"),
    reason: text("reason"),
    createdAt: timestamptz("created_at").notNull(),
  },
  (table) => [index("audit_events_shop_idx").on(table.shopId, table.createdAt)],
);

/**
 * Visual identity and public text of a shop (tenant table, one row per shop).
 * Stored as validated JSON; read through `tenantDb(shopId).branding` and always
 * re-resolved with safe defaults (server/branding/theme.ts).
 */
export const shopBranding = pgTable("shop_branding", {
  shopId: uuid("shop_id")
    .primaryKey()
    .references(() => shops.id, { onDelete: "cascade" }),
  theme: jsonb("theme").notNull().default({}),
  content: jsonb("content").notNull().default({}),
  updatedAt: timestamptz("updated_at").notNull().defaultNow(),
});

/**
 * Queue thermometer configuration (tenant table, one row per shop): weekly
 * opening hours and the "fila cheia" threshold, as validated JSON
 * (server/queue/opening-hours.ts). Written by the platform team's command;
 * no row or an invalid row means the public thermometer is hidden (Jp, 21/11).
 */
export const queueSettings = pgTable("queue_settings", {
  shopId: uuid("shop_id")
    .primaryKey()
    .references(() => shops.id, { onDelete: "cascade" }),
  config: jsonb("config").notNull(),
  updatedAt: timestamptz("updated_at").notNull().defaultNow(),
});

/**
 * Last queue information reported by the shop (tenant table, one row per
 * shop). T08 writes it; reading it never changes `updated_at` (the instant of
 * the shop's report, set from the server clock). Wait in whole minutes.
 * `revision` grows by one on every write: a form sends the revision it saw,
 * so a stale form (another tab) can never overwrite a newer report.
 */
export const queueStatus = pgTable(
  "queue_status",
  {
    shopId: uuid("shop_id")
      .primaryKey()
      .references(() => shops.id, { onDelete: "cascade" }),
    waitMinutes: integer("wait_minutes"),
    paused: boolean("paused").notNull().default(false),
    updatedAt: timestamptz("updated_at").notNull(),
    revision: integer("revision").notNull().default(0),
  },
  (table) => [
    check("queue_status_wait_range", sql`${table.waitMinutes} IS NULL OR ${table.waitMinutes} BETWEEN 0 AND 720`),
    check("queue_status_wait_or_pause", sql`${table.paused} OR ${table.waitMinutes} IS NOT NULL`),
  ],
);

export type Shop = typeof shops.$inferSelect;
export type Haircut = typeof haircuts.$inferSelect;
export type HaircutPhoto = typeof haircutPhotos.$inferSelect;
export type User = typeof users.$inferSelect;
