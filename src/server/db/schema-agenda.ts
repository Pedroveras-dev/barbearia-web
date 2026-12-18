import { sql } from "drizzle-orm";
import { boolean, check, foreignKey, index, integer, jsonb, pgTable, primaryKey, text, timestamp, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { shops, users } from "./schema";

// Fase 2 agenda and booking tables (tenant tables; row level security in migration 0011).
const tstz = (name: string) => timestamp(name, { withTimezone: true });

/** Per-shop agenda configuration (validated JSON, server/agenda/policy.ts) and Pix policy (null = no deposit). */
export const agendaSettings = pgTable("agenda_settings", {
  shopId: uuid("shop_id")
    .primaryKey()
    .references(() => shops.id, { onDelete: "cascade" }),
  config: jsonb("config").notNull(),
  paymentPolicy: jsonb("payment_policy"),
  updatedAt: tstz("updated_at").notNull().defaultNow(),
});

/** Public face of a staff member who takes bookings. `display_name` is public; the login username never is. */
export const barberProfiles = pgTable(
  "barber_profiles",
  {
    userId: uuid("user_id").primaryKey(),
    shopId: uuid("shop_id").notNull(),
    displayName: text("display_name").notNull(),
    bookable: boolean("bookable").notNull().default(false),
    hours: jsonb("hours").notNull().default({}),
    position: integer("position").notNull().default(0),
    /** Minutes after the booked time before "Cliente ausente" is allowed (Jp, 17/12/2026: 5 by default, set by each barber). */
    toleranceMinutes: integer("tolerance_minutes").notNull().default(5),
    updatedAt: tstz("updated_at").notNull().defaultNow(),
  },
  (t) => [
    foreignKey({ columns: [t.userId, t.shopId], foreignColumns: [users.id, users.shopId] }).onDelete("cascade"),
    unique("barber_profiles_user_shop_key").on(t.userId, t.shopId),
    check("barber_profiles_name_length", sql`char_length(${t.displayName}) BETWEEN 1 AND 60`),
    check("barber_profiles_tolerance_range", sql`${t.toleranceMinutes} BETWEEN 0 AND 60`),
  ],
);

/** Services of the shop. The margin blocks the agenda after the service ("margem por serviço"). */
export const services = pgTable(
  "services",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    shopId: uuid("shop_id")
      .notNull()
      .references(() => shops.id, { onDelete: "restrict" }),
    name: text("name").notNull(),
    bufferMinutes: integer("buffer_minutes").notNull().default(0),
    active: boolean("active").notNull().default(true),
    position: integer("position").notNull().default(0),
    createdAt: tstz("created_at").notNull().defaultNow(),
    updatedAt: tstz("updated_at").notNull().defaultNow(),
  },
  (t) => [
    unique("services_id_shop_key").on(t.id, t.shopId),
    unique("services_shop_name_key").on(t.shopId, t.name),
    check("services_name_length", sql`char_length(${t.name}) BETWEEN 1 AND 80`),
    check("services_buffer_range", sql`${t.bufferMinutes} BETWEEN 0 AND 120`),
  ],
);

/** Price and duration per barber (guide 2.1). Only active offers are bookable. */
export const barberServices = pgTable(
  "barber_services",
  {
    shopId: uuid("shop_id").notNull(),
    barberUserId: uuid("barber_user_id").notNull(),
    serviceId: uuid("service_id").notNull(),
    priceCents: integer("price_cents").notNull(),
    durationMinutes: integer("duration_minutes").notNull(),
    active: boolean("active").notNull().default(true),
  },
  (t) => [
    primaryKey({ columns: [t.barberUserId, t.serviceId] }),
    foreignKey({ columns: [t.barberUserId, t.shopId], foreignColumns: [barberProfiles.userId, barberProfiles.shopId] }).onDelete("cascade"),
    foreignKey({ columns: [t.serviceId, t.shopId], foreignColumns: [services.id, services.shopId] }).onDelete("cascade"),
    check("barber_services_price_range", sql`${t.priceCents} BETWEEN 0 AND 10000000`),
    check("barber_services_duration_range", sql`${t.durationMinutes} BETWEEN 5 AND 480`),
  ],
);

/** Days off and blocked periods of one barber. */
export const barberTimeOff = pgTable(
  "barber_time_off",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    shopId: uuid("shop_id").notNull(),
    barberUserId: uuid("barber_user_id").notNull(),
    startsAt: tstz("starts_at").notNull(),
    endsAt: tstz("ends_at").notNull(),
    createdBy: uuid("created_by").notNull(),
    createdAt: tstz("created_at").notNull(),
  },
  (t) => [
    foreignKey({ columns: [t.barberUserId, t.shopId], foreignColumns: [barberProfiles.userId, barberProfiles.shopId] }).onDelete("cascade"),
    index("barber_time_off_lookup_idx").on(t.shopId, t.barberUserId, t.startsAt),
    check("barber_time_off_order", sql`${t.endsAt} > ${t.startsAt}`),
  ],
);

/**
 * Customers of one shop (guide 2.8: only name, phone and consent). Personal
 * fields are erased on request or 12 months after the last activity; the row
 * stays, anonymized, so counts and audit keep their meaning.
 */
export const customers = pgTable(
  "customers",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    shopId: uuid("shop_id")
      .notNull()
      .references(() => shops.id, { onDelete: "restrict" }),
    name: text("name"),
    phone: text("phone"),
    consentAt: tstz("consent_at"),
    consentVersion: text("consent_version"),
    reinforcedDeposit: boolean("reinforced_deposit").notNull().default(false),
    lastActivityAt: tstz("last_activity_at").notNull(),
    anonymizedAt: tstz("anonymized_at"),
    createdAt: tstz("created_at").notNull(),
  },
  (t) => [
    unique("customers_id_shop_key").on(t.id, t.shopId),
    uniqueIndex("customers_shop_phone_key").on(t.shopId, t.phone).where(sql`${t.phone} IS NOT NULL`),
    index("customers_retention_idx").on(t.lastActivityAt).where(sql`${t.anonymizedAt} IS NULL`),
    check("customers_phone_format", sql`${t.phone} IS NULL OR ${t.phone} ~ '^55[1-9][0-9]{9,10}$'`),
    check("customers_name_length", sql`${t.name} IS NULL OR char_length(${t.name}) BETWEEN 1 AND 80`),
    check("customers_personal_with_consent", sql`(${t.phone} IS NULL AND ${t.name} IS NULL) OR ${t.consentAt} IS NOT NULL`),
    check("customers_anonymized_empty", sql`${t.anonymizedAt} IS NULL OR (${t.phone} IS NULL AND ${t.name} IS NULL)`),
  ],
);

/**
 * Bookings. `occupied_until` = end of service + margin. The exclusion
 * constraint (migration 0011) refuses two occupying bookings of one barber
 * overlapping in time: the database, not the code, prevents double booking.
 */
export const bookings = pgTable(
  "bookings",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    shopId: uuid("shop_id").notNull(),
    barberUserId: uuid("barber_user_id").notNull(),
    serviceId: uuid("service_id").notNull(),
    customerId: uuid("customer_id").notNull(),
    startsAt: tstz("starts_at").notNull(),
    endsAt: tstz("ends_at").notNull(),
    occupiedUntil: tstz("occupied_until").notNull(),
    state: text("state").notNull(),
    priceCents: integer("price_cents").notNull(),
    depositCents: integer("deposit_cents"),
    policySnapshot: jsonb("policy_snapshot").notNull(),
    holdExpiresAt: tstz("hold_expires_at"),
    manageTokenHash: text("manage_token_hash").notNull(),
    arrivedAt: tstz("arrived_at"),
    startedAt: tstz("started_at"),
    finishedAt: tstz("finished_at"),
    cancelledAt: tstz("cancelled_at"),
    cancelledBy: text("cancelled_by"),
    rescheduledFromId: uuid("rescheduled_from_id"),
    creditPaymentId: uuid("credit_payment_id"),
    creditCents: integer("credit_cents"),
    discountCents: integer("discount_cents"),
    createdAt: tstz("created_at").notNull(),
    updatedAt: tstz("updated_at").notNull(),
    revision: integer("revision").notNull().default(0),
    /** Optional note from whoever booked ("descrição opcional", Jp 17/12/2026). Never shown publicly. */
    note: text("note"),
    /** Made by a signed-in customer account (17/12/2026): only these show in "Minhas reservas" (phones are not verified). */
    byAccount: boolean("by_account").notNull().default(false),
  },
  (t) => [
    unique("bookings_id_shop_key").on(t.id, t.shopId),
    unique("bookings_manage_token_key").on(t.manageTokenHash),
    foreignKey({ columns: [t.barberUserId, t.shopId], foreignColumns: [barberProfiles.userId, barberProfiles.shopId] }).onDelete("restrict"),
    foreignKey({ columns: [t.serviceId, t.shopId], foreignColumns: [services.id, services.shopId] }).onDelete("restrict"),
    foreignKey({ columns: [t.customerId, t.shopId], foreignColumns: [customers.id, customers.shopId] }).onDelete("restrict"),
    index("bookings_agenda_idx").on(t.shopId, t.barberUserId, t.startsAt),
    index("bookings_customer_idx").on(t.shopId, t.customerId, t.state),
    check(
      "bookings_state_check",
      sql`${t.state} IN ('pending_payment', 'booked', 'arrived', 'in_service', 'completed', 'cancelled', 'no_show', 'expired')`,
    ),
    check("bookings_note_length", sql`${t.note} IS NULL OR char_length(${t.note}) BETWEEN 1 AND 300`),
    check("bookings_time_order", sql`${t.endsAt} > ${t.startsAt} AND ${t.occupiedUntil} >= ${t.endsAt}`),
    check("bookings_money", sql`${t.priceCents} >= 0 AND (${t.depositCents} IS NULL OR ${t.depositCents} BETWEEN 0 AND ${t.priceCents})`),
    check("bookings_pending_has_hold", sql`${t.state} <> 'pending_payment' OR (${t.holdExpiresAt} IS NOT NULL AND ${t.depositCents} IS NOT NULL)`),
    check("bookings_cancelled_by", sql`${t.cancelledBy} IS NULL OR ${t.cancelledBy} IN ('customer', 'shop', 'policy', 'reschedule')`),
    foreignKey({ columns: [t.rescheduledFromId, t.shopId], foreignColumns: [t.id, t.shopId] }).onDelete("restrict"),
    uniqueIndex("bookings_rescheduled_from_key").on(t.rescheduledFromId).where(sql`${t.rescheduledFromId} IS NOT NULL`),
    check("bookings_credit", sql`(${t.creditCents} IS NULL) = (${t.creditPaymentId} IS NULL) AND (${t.creditCents} IS NULL OR (${t.creditCents} > 0 AND ${t.creditCents} = ${t.depositCents}))`),
    check("bookings_discount", sql`${t.discountCents} IS NULL OR ${t.discountCents} > 0`),
  ],
);

/**
 * Unified queue of one barber (guide 2.4/2.5): bookings that arrived and
 * walk-ins, ordered by position. A walk-in "Contar atendimento" has no
 * customer (anonymous); "Identificar cliente" links one with consent.
 */
export const queueItems = pgTable(
  "queue_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    shopId: uuid("shop_id").notNull(),
    barberUserId: uuid("barber_user_id").notNull(),
    source: text("source").notNull(),
    bookingId: uuid("booking_id"),
    customerId: uuid("customer_id"),
    serviceId: uuid("service_id"),
    durationMinutes: integer("duration_minutes").notNull(),
    state: text("state").notNull(),
    position: integer("position").notNull(),
    createdBy: uuid("created_by").notNull(),
    createdAt: tstz("created_at").notNull(),
    startedAt: tstz("started_at"),
    finishedAt: tstz("finished_at"),
  },
  (t) => [
    foreignKey({ columns: [t.barberUserId, t.shopId], foreignColumns: [barberProfiles.userId, barberProfiles.shopId] }).onDelete("restrict"),
    foreignKey({ columns: [t.bookingId, t.shopId], foreignColumns: [bookings.id, bookings.shopId] }).onDelete("restrict"),
    foreignKey({ columns: [t.customerId, t.shopId], foreignColumns: [customers.id, customers.shopId] }).onDelete("restrict"),
    foreignKey({ columns: [t.serviceId, t.shopId], foreignColumns: [services.id, services.shopId] }).onDelete("restrict"),
    foreignKey({ columns: [t.createdBy, t.shopId], foreignColumns: [users.id, users.shopId] }).onDelete("restrict"),
    uniqueIndex("queue_items_booking_key").on(t.bookingId).where(sql`${t.bookingId} IS NOT NULL`),
    index("queue_items_open_idx").on(t.shopId, t.barberUserId, t.state, t.position),
    check("queue_items_source_check", sql`${t.source} IN ('booking', 'walk_in')`),
    check("queue_items_source_booking", sql`(${t.source} = 'booking') = (${t.bookingId} IS NOT NULL)`),
    check("queue_items_state_check", sql`${t.state} IN ('waiting', 'in_service', 'done', 'cancelled')`),
    check("queue_items_duration_range", sql`${t.durationMinutes} BETWEEN 5 AND 480`),
  ],
);

export type Booking = typeof bookings.$inferSelect;
export type Service = typeof services.$inferSelect;
export type BarberProfile = typeof barberProfiles.$inferSelect;
export type Customer = typeof customers.$inferSelect;
export type QueueItem = typeof queueItems.$inferSelect;
