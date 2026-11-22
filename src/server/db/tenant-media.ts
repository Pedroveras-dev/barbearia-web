import "server-only";

import { and, asc, eq, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";

import type { Executor } from "./client";
import { haircutPhotos, haircuts, mediaAssets, users } from "./schema";
import { mediaObjectCleanup, photoConsents } from "./schema-media";
import { isUuid, type ShopId } from "./shop-id";

export type MediaKind = "cover" | "before" | "after";
export type StoredMediaPhoto = { id: string; privateKey: string; publicKey: string | null; width: number; height: number };
export type StoredLogo = { id: string; publicKey: string; width: number; height: number };
export type CleanupRef = { id: string; bucket: "private" | "public"; key: string };
export type PanelSlotRow = {
  kind: MediaKind;
  alt: string;
  asset: string | null;
  mediaId: string | null;
  privateKey: string | null;
  publicKey: string | null;
  width: number | null;
  height: number | null;
  consentReference: string | null;
  consentRegisteredAt: Date | null;
  consentRegisteredBy: string | null;
};
/** Demo asset, or an upload that is ready, has a public copy AND an active consent. */
export type ShowcaseRow = {
  haircutId: string;
  kind: MediaKind;
  alt: string;
  asset: string | null;
  publicKey: string | null;
  width: number | null;
  height: number | null;
};

/** Grace period of a "pending" row: a finalization slower than this loses its object. */
export const PENDING_GRACE_MS = 15 * 60_000;

/**
 * Tenant-scoped media data (T10). Every statement is bound to `shopId` from
 * the closure; an id of another shop behaves as missing. Mounted as
 * `tenantDb(shopId).media`. Mutations are meant to run inside the caller's
 * transaction (withStaffLock), which already locks the shop row.
 */
export function mediaStore(shopId: ShopId, db: Executor) {
  const readyPhoto = (mediaId: string) =>
    and(eq(mediaAssets.shopId, shopId), eq(mediaAssets.id, mediaId), eq(mediaAssets.purpose, "haircut_photo"), eq(mediaAssets.state, "ready"));
  const activeConsentOf = (mediaId: string) => and(eq(photoConsents.shopId, shopId), eq(photoConsents.mediaId, mediaId), isNull(photoConsents.revokedAt));

  async function addCleanup(input: { bucket: "private" | "public"; key: string; reason: "pending" | "remove"; now: Date }): Promise<CleanupRef> {
    const notBefore = input.reason === "pending" ? new Date(input.now.getTime() + PENDING_GRACE_MS) : input.now;
    const [row] = await db
      .insert(mediaObjectCleanup)
      .values({ shopId, bucket: input.bucket, objectKey: input.key, reason: input.reason, notBefore, createdAt: input.now })
      .returning({ id: mediaObjectCleanup.id });
    if (!row) throw new Error("Insert returned no row");
    return { id: row.id, bucket: input.bucket, key: input.key };
  }

  return {
    shopId,

    /** Fresh role and active flag of a user of this shop (read-only checks). */
    async readActor(userId: string): Promise<{ role: "owner" | "barber"; active: boolean } | null> {
      if (!isUuid(userId)) return null;
      const [row] = await db.select({ role: users.role, active: users.active }).from(users).where(and(eq(users.shopId, shopId), eq(users.id, userId)));
      return row ?? null;
    },

    async haircutExists(haircutId: string): Promise<boolean> {
      if (!isUuid(haircutId)) return false;
      const [row] = await db.select({ id: haircuts.id }).from(haircuts).where(and(eq(haircuts.shopId, shopId), eq(haircuts.id, haircutId)));
      return row !== undefined;
    },

    /** Media id occupying a slot (null when empty or holding a demo asset). */
    async slotMediaId(haircutId: string, kind: MediaKind): Promise<string | null> {
      const [row] = await db
        .select({ mediaId: haircutPhotos.mediaId })
        .from(haircutPhotos)
        .where(and(eq(haircutPhotos.shopId, shopId), eq(haircutPhotos.haircutId, haircutId), eq(haircutPhotos.kind, kind)));
      return row?.mediaId ?? null;
    },

    /** Kinds of a haircut held by uploads (the demo seed must never replace them). */
    async mediaKindsOf(haircutId: string): Promise<MediaKind[]> {
      const rows = await db
        .select({ kind: haircutPhotos.kind })
        .from(haircutPhotos)
        .where(and(eq(haircutPhotos.shopId, shopId), eq(haircutPhotos.haircutId, haircutId), isNotNull(haircutPhotos.mediaId)));
      return rows.map((row) => row.kind);
    },

    /** Puts an upload in the slot, replacing a demo asset; false when an upload already holds it. */
    async attachToSlot(input: { haircutId: string; kind: MediaKind; mediaId: string; alt: string }): Promise<boolean> {
      const values = { shopId, haircutId: input.haircutId, kind: input.kind, asset: null, mediaId: input.mediaId, alt: input.alt };
      const rows = await db
        .insert(haircutPhotos)
        .values(values)
        .onConflictDoUpdate({
          target: [haircutPhotos.haircutId, haircutPhotos.kind],
          set: { asset: null, mediaId: input.mediaId, alt: input.alt },
          setWhere: and(eq(haircutPhotos.shopId, shopId), isNull(haircutPhotos.mediaId)),
        })
        .returning({ id: haircutPhotos.id });
      return rows.length > 0;
    },

    async freeSlot(mediaId: string): Promise<void> {
      await db.delete(haircutPhotos).where(and(eq(haircutPhotos.shopId, shopId), eq(haircutPhotos.mediaId, mediaId)));
    },

    // ---- outbox of objects that may exist but must not stay ----

    addCleanup,

    /** False when the row is already gone (the cleanup took it): the caller must abort. */
    async removeCleanup(id: string): Promise<boolean> {
      const rows = await db
        .delete(mediaObjectCleanup)
        .where(and(eq(mediaObjectCleanup.shopId, shopId), eq(mediaObjectCleanup.id, id)))
        .returning({ id: mediaObjectCleanup.id });
      return rows.length > 0;
    },

    async bumpCleanupAttempts(id: string): Promise<void> {
      await db
        .update(mediaObjectCleanup)
        .set({ attempts: sql`${mediaObjectCleanup.attempts} + 1` })
        .where(and(eq(mediaObjectCleanup.shopId, shopId), eq(mediaObjectCleanup.id, id)));
    },

    // ---- photos ----

    async insertPhoto(input: { id: string; privateKey: string; width: number; height: number; bytes: number; createdBy: string; now: Date }): Promise<void> {
      await db.insert(mediaAssets).values({
        id: input.id,
        shopId,
        purpose: "haircut_photo",
        state: "ready",
        privateKey: input.privateKey,
        width: input.width,
        height: input.height,
        bytes: input.bytes,
        createdBy: input.createdBy,
        createdAt: input.now,
        updatedAt: input.now,
      });
    },

    async findPhoto(mediaId: string): Promise<StoredMediaPhoto | null> {
      if (!isUuid(mediaId)) return null;
      const [row] = await db
        .select({ id: mediaAssets.id, privateKey: mediaAssets.privateKey, publicKey: mediaAssets.publicKey, width: mediaAssets.width, height: mediaAssets.height })
        .from(mediaAssets)
        .where(readyPhoto(mediaId))
        .for("update");
      return row && row.privateKey !== null ? { ...row, privateKey: row.privateKey } : null;
    },

    /** The trigger media_assets_require_consent refuses a key without an active consent. */
    async setPublicKey(mediaId: string, key: string | null, now: Date): Promise<void> {
      await db.update(mediaAssets).set({ publicKey: key, updatedAt: now }).where(readyPhoto(mediaId));
    },

    async markPhotoDeleted(mediaId: string, now: Date): Promise<void> {
      await db.update(mediaAssets).set({ state: "deleted", publicKey: null, deletedAt: now, updatedAt: now }).where(readyPhoto(mediaId));
    },

    // ---- consents (rows are never deleted; the trigger allows only one revocation) ----

    async hasActiveConsent(mediaId: string): Promise<boolean> {
      const [row] = await db.select({ id: photoConsents.id }).from(photoConsents).where(activeConsentOf(mediaId));
      return row !== undefined;
    },

    async insertConsent(input: { mediaId: string; reference: string; registeredBy: string; now: Date }): Promise<void> {
      await db.insert(photoConsents).values({
        shopId,
        mediaId: input.mediaId,
        scope: "showcase",
        reference: input.reference,
        registeredBy: input.registeredBy,
        registeredAt: input.now,
      });
    },

    async revokeConsent(input: { mediaId: string; revokedBy: string; reason: string; now: Date }): Promise<boolean> {
      const rows = await db
        .update(photoConsents)
        .set({ revokedAt: input.now, revokedBy: input.revokedBy, revokeReason: input.reason })
        .where(activeConsentOf(input.mediaId))
        .returning({ id: photoConsents.id });
      return rows.length > 0;
    },

    // ---- logo ----

    async activeLogo(): Promise<StoredLogo | null> {
      const [row] = await db
        .select({ id: mediaAssets.id, publicKey: mediaAssets.publicKey, width: mediaAssets.width, height: mediaAssets.height })
        .from(mediaAssets)
        .where(and(eq(mediaAssets.shopId, shopId), eq(mediaAssets.purpose, "logo"), eq(mediaAssets.state, "ready"), isNotNull(mediaAssets.publicKey)));
      return row && row.publicKey !== null ? { ...row, publicKey: row.publicKey } : null;
    },

    async insertLogo(input: { id: string; publicKey: string; width: number; height: number; bytes: number; createdBy: string; now: Date }): Promise<void> {
      await db.insert(mediaAssets).values({ ...input, shopId, purpose: "logo", state: "ready", privateKey: null, createdAt: input.now, updatedAt: input.now });
    },

    async markLogoDeleted(id: string, now: Date): Promise<void> {
      await db
        .update(mediaAssets)
        .set({ state: "deleted", publicKey: null, deletedAt: now, updatedAt: now })
        .where(and(eq(mediaAssets.shopId, shopId), eq(mediaAssets.id, id), eq(mediaAssets.purpose, "logo")));
    },

    // ---- reads ----

    /** Slots of one haircut with the media row and its active consent (panel). */
    async panelSlots(haircutId: string): Promise<PanelSlotRow[]> {
      if (!isUuid(haircutId)) return [];
      return db
        .select({
          kind: haircutPhotos.kind,
          alt: haircutPhotos.alt,
          asset: haircutPhotos.asset,
          mediaId: mediaAssets.id,
          privateKey: mediaAssets.privateKey,
          publicKey: mediaAssets.publicKey,
          width: mediaAssets.width,
          height: mediaAssets.height,
          consentReference: photoConsents.reference,
          consentRegisteredAt: photoConsents.registeredAt,
          consentRegisteredBy: users.username,
        })
        .from(haircutPhotos)
        .leftJoin(mediaAssets, and(eq(mediaAssets.id, haircutPhotos.mediaId), eq(mediaAssets.shopId, shopId), eq(mediaAssets.state, "ready")))
        .leftJoin(photoConsents, and(eq(photoConsents.mediaId, mediaAssets.id), eq(photoConsents.shopId, shopId), isNull(photoConsents.revokedAt)))
        .leftJoin(users, and(eq(users.id, photoConsents.registeredBy), eq(users.shopId, shopId)))
        .where(and(eq(haircutPhotos.shopId, shopId), eq(haircutPhotos.haircutId, haircutId)))
        .orderBy(asc(haircutPhotos.kind));
    },

    /** Public photos of these haircuts of this shop only (T09 demo + T10 consented uploads). */
    async showcasePhotos(haircutIds: readonly string[]): Promise<ShowcaseRow[]> {
      const ids = haircutIds.filter(isUuid);
      if (ids.length === 0) return [];
      const consented = sql`exists (select 1 from ${photoConsents} where ${photoConsents.mediaId} = ${mediaAssets.id} and ${photoConsents.shopId} = ${shopId} and ${photoConsents.revokedAt} is null)`;
      const eligibleMedia = and(eq(mediaAssets.state, "ready"), eq(mediaAssets.purpose, "haircut_photo"), isNotNull(mediaAssets.publicKey), consented);
      return db
        .select({
          haircutId: haircutPhotos.haircutId,
          kind: haircutPhotos.kind,
          alt: haircutPhotos.alt,
          asset: haircutPhotos.asset,
          publicKey: mediaAssets.publicKey,
          width: mediaAssets.width,
          height: mediaAssets.height,
        })
        .from(haircutPhotos)
        .leftJoin(mediaAssets, and(eq(mediaAssets.id, haircutPhotos.mediaId), eq(mediaAssets.shopId, shopId)))
        .where(and(eq(haircutPhotos.shopId, shopId), inArray(haircutPhotos.haircutId, ids), or(isNotNull(haircutPhotos.asset), eligibleMedia)))
        .orderBy(asc(haircutPhotos.haircutId), asc(haircutPhotos.kind));
    },
  };
}

export type MediaStore = ReturnType<typeof mediaStore>;
