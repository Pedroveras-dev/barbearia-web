import { randomBytes } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative, sep } from "node:path";

import { sql } from "drizzle-orm";
import { afterAll, expect } from "vitest";

import { saveHaircut } from "@/features/haircuts/server/catalog";
import { setPasswordWithToken } from "@/server/auth/password-tokens";
import { createBarber } from "@/server/auth/staff";
import type { AuthSession } from "@/server/auth/types";
import { getDb } from "@/server/db/client";
import { tenantDb } from "@/server/db/tenant";
import type { MediaResult } from "@/server/media/contract";
import { getMediaStorage, type Bucket, type ObjectStorage } from "@/server/media/storage";

import { shopWithOwner, signIn, testPassword, type TestShop } from "./auth-fixtures";

/**
 * Media tests run on the LOCAL driver over a fresh temporary directory and a
 * random signing secret (set before anything reads the configuration; each
 * test file has its own module instance). Images are generated (support/media-images).
 */
export const MEDIA_DIR = mkdtempSync(join(tmpdir(), "barbearia-midia-"));
process.env.MEDIA_STORAGE = "local";
process.env.MEDIA_LOCAL_DIR = MEDIA_DIR;
process.env.MEDIA_LOCAL_SIGNING_SECRET = randomBytes(32).toString("hex");
process.env.MEDIA_SIGNED_URL_SECONDS = "300";
afterAll(() => rm(MEDIA_DIR, { recursive: true, force: true }));

export const T0 = new Date("2026-11-22T12:00:00.000Z");
export const later = (ms: number, from: Date = T0) => new Date(from.getTime() + ms);
export const MIN = 60_000;

/** Empties the temporary store (the database is truncated by setup.ts before each test). */
export async function resetMediaDir(): Promise<void> {
  await rm(join(MEDIA_DIR, "private"), { recursive: true, force: true });
  await rm(join(MEDIA_DIR, "public"), { recursive: true, force: true });
}

export function envStorage(): ObjectStorage {
  const storage = getMediaStorage();
  if (!storage) throw new Error("media storage not configured for tests");
  return storage;
}

export type MediaShop = TestShop & { owner: string; ownerSession: AuthSession; haircutId: string };

/** Shop with an owner session and one published haircut holding a demo cover. */
export async function mediaShop(slug: string): Promise<MediaShop> {
  const shop = await shopWithOwner(slug, "dono", T0);
  const { session } = await signIn(shop.id, shop.owner, shop.ownerPassword, T0);
  const saved = await saveHaircut(shop.id, {
    slug: "corte-teste",
    name: `Corte de teste ${slug} (fictício)`,
    status: "published",
    position: 1,
    photos: [{ kind: "cover", asset: "demo:corte-classico", alt: "Ilustração de demonstração" }],
  });
  if (!saved.ok) throw new Error(saved.error.message);
  return { ...shop, ownerSession: session, haircutId: saved.data.id };
}

export async function barberOf(shop: MediaShop): Promise<AuthSession> {
  const created = await createBarber(shop.ownerSession, "barbeiro", T0);
  if (!created.ok) throw new Error(created.error.code);
  const password = testPassword();
  await setPasswordWithToken({ shopId: shop.id, shopSlug: shop.slug, token: created.data.token, newPassword: password, now: T0 });
  return (await signIn(shop.id, "barbeiro", password, T0)).session;
}

export function unwrap<T>(result: MediaResult<T>): T {
  if (!result.ok) throw new Error(`expected ok, got ${result.error.code}`);
  return result.data;
}

export function expectCode(result: { ok: true } | { ok: false; error: { code: string } }, code: string): void {
  expect(result.ok ? "ok" : result.error.code).toBe(code);
}

/** Keys of every object currently stored in a bucket of the temporary directory. */
export async function storedKeys(bucket: Bucket): Promise<string[]> {
  const root = join(MEDIA_DIR, bucket);
  try {
    const entries = await readdir(root, { recursive: true, withFileTypes: true });
    // Object keys always use "/" (the database CHECK and the R2 driver depend on it);
    // `relative` returns the platform separator, which is "\" on Windows.
    return entries
      .filter((entry) => entry.isFile())
      .map((entry) => relative(root, join(entry.parentPath, entry.name)).split(sep).join("/"))
      .sort();
  } catch {
    return [];
  }
}

export async function mediaRow(id: string) {
  const rows = await getDb().execute(sql`select state, private_key, public_key, deleted_at from media_assets where id = ${id}`);
  return rows.rows[0] as { state: string; private_key: string | null; public_key: string | null; deleted_at: Date | null } | undefined;
}

export async function cleanupRows() {
  const rows = await getDb().execute(sql`select bucket, object_key, reason, attempts from media_object_cleanup order by created_at, object_key`);
  return rows.rows as { bucket: string; object_key: string; reason: string; attempts: number }[];
}

export const photosOf = (shop: MediaShop) => tenantDb(shop.id).haircuts.photosOf([shop.haircutId]);

/** Storage that delegates to the real temporary store, with switchable faults. */
export function faultyStorage(base: ObjectStorage) {
  const faults = { put: null as null | "before" | "after", delete: false, get: false, onPut: null as null | (() => Promise<void>) };
  const storage: ObjectStorage = {
    async put(bucket, key, bytes) {
      if (faults.put === "before") throw Object.assign(new Error("simulated"), { name: "SimulatedStorageError" });
      await base.put(bucket, key, bytes);
      if (faults.onPut) await faults.onPut();
      if (faults.put === "after") throw Object.assign(new Error("simulated"), { name: "SimulatedTimeout" });
    },
    async get(bucket, key) {
      if (faults.get) throw new Error("simulated");
      return base.get(bucket, key);
    },
    async delete(bucket, key) {
      if (faults.delete) throw Object.assign(new Error("simulated"), { name: "SimulatedStorageError" });
      return base.delete(bucket, key);
    },
    signPrivateUrl: (input) => base.signPrivateUrl(input),
    publicUrl: (key) => base.publicUrl(key),
  };
  return { storage, faults };
}
