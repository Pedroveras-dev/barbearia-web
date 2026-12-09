import "server-only";

import { eq } from "drizzle-orm";
import { DatabaseError } from "pg";

import { getDb, type Executor } from "@/server/db/client";
import { shops } from "@/server/db/schema";
import { toShopId, type ShopId } from "@/server/db/shop-id";

import { invalidateShopLookup } from "@/server/protection/public-reads";

import { createShopInputSchema } from "./shop-input";

/**
 * Platform operations (outside tenant scope). Centralized here on purpose:
 * feature code must not import this module.
 */
export type PlatformShop = { id: ShopId; slug: string; name: string; createdAt: Date };

export type CreateShopResult =
  | { ok: true; data: PlatformShop }
  | { ok: false; error: { code: "invalid_input" | "slug_taken"; message: string } };

const UNIQUE_VIOLATION = "23505";

function toPlatformShop(row: typeof shops.$inferSelect): PlatformShop {
  return { id: toShopId(row.id), slug: row.slug, name: row.name, createdAt: row.createdAt };
}

/**
 * Low-level shop insert. Production onboarding goes through `onboardShop`,
 * which also creates the first owner (a shop must never lack an active owner).
 */
export async function createShop(input: unknown, db: Executor = getDb()): Promise<CreateShopResult> {
  const parsed = createShopInputSchema.safeParse(input);
  if (!parsed.success) {
    const message = parsed.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`).join("; ");
    return { ok: false, error: { code: "invalid_input", message } };
  }

  try {
    const [row] = await db.insert(shops).values(parsed.data).returning();
    if (!row) throw new Error("Insert returned no row");
    // A lookup of this slug may have been cached as "unknown" a moment ago.
    invalidateShopLookup(row.slug);
    return { ok: true, data: toPlatformShop(row) };
  } catch (error) {
    // drizzle wraps driver errors; the pg error is the cause.
    const cause = error instanceof Error && error.cause instanceof DatabaseError ? error.cause : error;
    if (cause instanceof DatabaseError && cause.code === UNIQUE_VIOLATION) {
      return { ok: false, error: { code: "slug_taken", message: "Endereço já está em uso" } };
    }
    throw error;
  }
}

export async function findShopBySlug(slug: string): Promise<PlatformShop | null> {
  const [row] = await getDb().select().from(shops).where(eq(shops.slug, slug)).limit(1);
  return row ? toPlatformShop(row) : null;
}
