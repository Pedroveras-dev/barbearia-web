import "server-only";

import { randomUUID } from "node:crypto";

import type { CleanupRef } from "@/server/db/tenant-media";

import type { MediaService } from "./contract";
import { newLogoKey } from "./keys";
import { processUpload } from "./process-image";
import { audit, failure, locked, logStorageError, mayManage, MediaFailure, settleRemovals, type MediaDeps } from "./service-shared";

type LogoOperations = Pick<MediaService, "uploadLogo" | "removeLogo">;

/** Logo (MIDIA.md §3.7): public by nature, no consent; replaced atomically. */
export function logoOperations(deps: MediaDeps): LogoOperations {
  return {
    async uploadLogo(actor, input, now) {
      if (!mayManage(actor)) return failure("forbidden");
      const storage = deps.storage();
      if (!storage) return failure("storage_unconfigured");
      if (!(input.bytes instanceof Uint8Array)) return failure("invalid_image");
      const processed = await processUpload(input.bytes, "logo");
      if (!processed.ok) return failure(processed.code);

      const logoId = randomUUID();
      const key = newLogoKey(actor.shopId);
      const pending = await locked(actor, (media) => media.addCleanup({ bucket: "public", key, reason: "pending", now }));
      if (!pending.ok) return pending;

      try {
        await storage.put("public", key, processed.image.bytes);
      } catch (error) {
        logStorageError("envio da logo", error);
        return failure("storage_unavailable");
      }

      const saved = await locked(actor, async (media, tx) => {
        if (!(await media.removeCleanup(pending.data.id))) throw new MediaFailure("storage_unavailable");
        const refs: CleanupRef[] = [];
        const previous = await media.activeLogo();
        if (previous) {
          await media.markLogoDeleted(previous.id, now);
          refs.push(await media.addCleanup({ bucket: "public", key: previous.publicKey, reason: "remove", now }));
        }
        const { width, height, bytes } = processed.image;
        await media.insertLogo({ id: logoId, publicKey: key, width, height, bytes: bytes.length, createdBy: actor.userId, now });
        await audit(tx, actor, "media.logo_updated", `logo:${logoId}`, now);
        return refs;
      });
      if (!saved.ok) {
        // The transaction rolled back: the new object is referenced by nothing.
        await settleRemovals(storage, actor, [pending.data]);
        return saved;
      }
      await settleRemovals(storage, actor, saved.data);
      return { ok: true, data: { publicUrl: storage.publicUrl(key) } };
    },

    async removeLogo(actor, now) {
      if (!mayManage(actor)) return failure("forbidden");
      const result = await locked(actor, async (media, tx) => {
        const current = await media.activeLogo();
        if (!current) throw new MediaFailure("not_found");
        await media.markLogoDeleted(current.id, now);
        const ref = await media.addCleanup({ bucket: "public", key: current.publicKey, reason: "remove", now });
        await audit(tx, actor, "media.logo_removed", `logo:${current.id}`, now);
        return [ref];
      });
      if (!result.ok) return result;
      await settleRemovals(deps.storage(), actor, result.data);
      return { ok: true, data: undefined };
    },
  };
}
