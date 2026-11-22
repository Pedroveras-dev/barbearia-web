import "server-only";

import { can } from "@/server/auth/permissions";
import { isUuid } from "@/server/db/shop-id";
import { tenantDb } from "@/server/db/tenant";
import type { PanelSlotRow } from "@/server/db/tenant-media";

import type { MediaService, PanelPhoto, PanelPhotoStatus, PhotoKind } from "./contract";
import { failure, type MediaDeps } from "./service-shared";
import type { ObjectStorage } from "./storage";

const KIND_ORDER: readonly PhotoKind[] = ["cover", "before", "after"];

/**
 * Owner's view of a haircut's photo slots (read-only, no lock). Role and
 * active flag are re-read from the database: a barber or a deactivated owner
 * gets "forbidden". Signed previews are issued only after that check, and no
 * object key ever leaves the server (except inside an R2 presigned URL).
 */
export function panelOperations(deps: MediaDeps): Pick<MediaService, "loadPanelPhotos"> {
  return {
    async loadPanelPhotos(actor, haircutId, now) {
      const media = tenantDb(actor.shopId).media;
      const current = await media.readActor(actor.userId);
      if (!current?.active || !can(current.role, "catalog.manage")) return failure("forbidden");
      if (!isUuid(haircutId) || !(await media.haircutExists(haircutId))) return failure("not_found");
      const rows = await media.panelSlots(haircutId);
      const storage = deps.storage();
      const photos: PanelPhoto[] = [];
      for (const kind of KIND_ORDER) {
        const row = rows.find((candidate) => candidate.kind === kind);
        const photo = row ? await toPanelPhoto(row, storage, actor.shopId, now) : null;
        if (photo) photos.push(photo);
      }
      return { ok: true, data: photos };
    },
  };
}

async function toPanelPhoto(row: PanelSlotRow, storage: ObjectStorage | null, shopId: string, now: Date): Promise<PanelPhoto | null> {
  if (row.asset !== null) {
    return { kind: row.kind, alt: row.alt, status: "demo", mediaId: null, preview: { type: "demo", asset: row.asset }, publicUrl: null, consent: null, width: null, height: null };
  }
  if (row.mediaId === null || row.privateKey === null) return null;
  const consent =
    row.consentReference !== null && row.consentRegisteredAt !== null && row.consentRegisteredBy !== null
      ? { reference: row.consentReference, registeredAt: row.consentRegisteredAt, registeredBy: row.consentRegisteredBy }
      : null;
  const status: PanelPhotoStatus = row.publicKey !== null ? "published" : consent ? "authorized" : "needs_consent";
  const signed = storage ? await storage.signPrivateUrl({ shopId, mediaId: row.mediaId, key: row.privateKey, now }) : null;
  return {
    kind: row.kind,
    alt: row.alt,
    status,
    mediaId: row.mediaId,
    preview: signed ? { type: "signed", url: signed.url, expiresAt: signed.expiresAt } : null,
    publicUrl: row.publicKey !== null && storage ? storage.publicUrl(row.publicKey) : null,
    consent,
    width: row.width,
    height: row.height,
  };
}
