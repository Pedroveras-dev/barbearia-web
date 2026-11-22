import "server-only";

import { randomUUID } from "node:crypto";

import type { CleanupRef, MediaStore } from "@/server/db/tenant-media";
import { isUuid } from "@/server/db/shop-id";

import { MEDIA_LIMITS, type MediaService } from "./contract";
import { newPublicPhotoKey, privateMasterKey } from "./keys";
import { derivePublicCopy, processUpload } from "./process-image";
import {
  audit,
  cleanNonPersonalText,
  failure,
  isPhotoKind,
  locked,
  logStorageError,
  mayManage,
  MediaFailure,
  settleRemovals,
  type MediaDeps,
} from "./service-shared";

type PhotoOperations = Pick<MediaService, "uploadHaircutPhoto" | "publishPhoto" | "unpublishPhoto" | "deletePhoto">;

/** Photo flows of MIDIA.md §3 (1, 3, 4, 6). Outbox rows make every interruption recoverable (§4). */
export function photoOperations(deps: MediaDeps): PhotoOperations {
  return {
    async uploadHaircutPhoto(actor, input, now) {
      if (!mayManage(actor)) return failure("forbidden");
      const alt = cleanNonPersonalText(input.alt, MEDIA_LIMITS.altMax);
      if (!isPhotoKind(input.kind) || alt === null) return failure("invalid_input");
      if (!isUuid(input.haircutId)) return failure("not_found");
      const storage = deps.storage();
      if (!storage) return failure("storage_unconfigured");
      if (!(input.bytes instanceof Uint8Array)) return failure("invalid_image");
      const processed = await processUpload(input.bytes, "photo");
      if (!processed.ok) return failure(processed.code);

      const mediaId = randomUUID();
      const key = privateMasterKey(actor.shopId, mediaId);
      const pending = await locked(actor, async (media) => {
        if (!(await media.haircutExists(input.haircutId))) throw new MediaFailure("not_found");
        if (await media.slotMediaId(input.haircutId, input.kind)) throw new MediaFailure("slot_taken");
        return media.addCleanup({ bucket: "private", key, reason: "pending", now });
      });
      if (!pending.ok) return pending;

      try {
        await storage.put("private", key, processed.image.bytes);
      } catch (error) {
        logStorageError("envio do original", error);
        return failure("storage_unavailable");
      }

      const saved = await locked(actor, async (media, tx) => {
        if (!(await media.haircutExists(input.haircutId))) throw new MediaFailure("not_found");
        if (!(await media.removeCleanup(pending.data.id))) throw new MediaFailure("storage_unavailable");
        const { width, height, bytes } = processed.image;
        await media.insertPhoto({ id: mediaId, privateKey: key, width, height, bytes: bytes.length, createdBy: actor.userId, now });
        if (!(await media.attachToSlot({ haircutId: input.haircutId, kind: input.kind, mediaId, alt }))) throw new MediaFailure("slot_taken");
        await audit(tx, actor, "media.photo_uploaded", `foto:${mediaId}`, now, `tipo=${input.kind}`);
        return { mediaId };
      });
      // Any failed finalization rolled back, so the stored object is referenced by nothing: remove it now.
      if (!saved.ok) await settleRemovals(storage, actor, [pending.data]);
      return saved;
    },

    async publishPhoto(actor, input, now) {
      if (!mayManage(actor)) return failure("forbidden");
      if (!isUuid(input.mediaId)) return failure("not_found");
      const storage = deps.storage();
      if (!storage) return failure("storage_unconfigured");

      const key = newPublicPhotoKey(actor.shopId);
      const checkPublishable = async (media: MediaStore) => {
        const photo = await media.findPhoto(input.mediaId);
        if (!photo) throw new MediaFailure("not_found");
        if (photo.publicKey !== null) throw new MediaFailure("already_published");
        if (!(await media.hasActiveConsent(photo.id))) throw new MediaFailure("consent_required");
        return photo;
      };
      const reserved = await locked(actor, async (media) => {
        const photo = await checkPublishable(media);
        return { privateKey: photo.privateKey, pending: await media.addCleanup({ bucket: "public", key, reason: "pending", now }) };
      });
      if (!reserved.ok) return reserved;

      try {
        const master = await storage.get("private", reserved.data.privateKey);
        if (!master) throw new Error("MasterMissing");
        const copy = await derivePublicCopy(master);
        await storage.put("public", key, copy.bytes);
      } catch (error) {
        logStorageError("publicação", error);
        return failure("storage_unavailable");
      }

      const published = await locked(actor, async (media, tx) => {
        await checkPublishable(media);
        if (!(await media.removeCleanup(reserved.data.pending.id))) throw new MediaFailure("storage_unavailable");
        await media.setPublicKey(input.mediaId, key, now);
        await audit(tx, actor, "media.photo_published", `foto:${input.mediaId}`, now);
        return { publicUrl: storage.publicUrl(key) };
      });
      if (!published.ok) await settleRemovals(storage, actor, [reserved.data.pending]);
      return published;
    },

    async unpublishPhoto(actor, input, now) {
      if (!mayManage(actor)) return failure("forbidden");
      if (!isUuid(input.mediaId)) return failure("not_found");
      const result = await locked(actor, async (media, tx) => {
        const photo = await media.findPhoto(input.mediaId);
        if (!photo) throw new MediaFailure("not_found");
        if (photo.publicKey === null) throw new MediaFailure("not_published");
        await media.setPublicKey(photo.id, null, now);
        const ref = await media.addCleanup({ bucket: "public", key: photo.publicKey, reason: "remove", now });
        await audit(tx, actor, "media.photo_unpublished", `foto:${photo.id}`, now);
        return [ref];
      });
      if (!result.ok) return result;
      await settleRemovals(deps.storage(), actor, result.data);
      return { ok: true, data: undefined };
    },

    async deletePhoto(actor, input, now) {
      if (!mayManage(actor)) return failure("forbidden");
      if (!isUuid(input.mediaId)) return failure("not_found");
      const result = await locked(actor, async (media, tx) => {
        const photo = await media.findPhoto(input.mediaId);
        if (!photo) throw new MediaFailure("not_found");
        await media.markPhotoDeleted(photo.id, now);
        await media.freeSlot(photo.id);
        const refs: CleanupRef[] = [];
        if (photo.publicKey !== null) refs.push(await media.addCleanup({ bucket: "public", key: photo.publicKey, reason: "remove", now }));
        refs.push(await media.addCleanup({ bucket: "private", key: photo.privateKey, reason: "remove", now }));
        await audit(tx, actor, "media.photo_deleted", `foto:${photo.id}`, now);
        return refs;
      });
      if (!result.ok) return result;
      await settleRemovals(deps.storage(), actor, result.data);
      return { ok: true, data: undefined };
    },
  };
}
