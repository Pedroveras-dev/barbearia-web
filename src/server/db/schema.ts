import { index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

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
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("haircuts_shop_id_idx").on(table.shopId)],
);

export type Shop = typeof shops.$inferSelect;
export type Haircut = typeof haircuts.$inferSelect;
