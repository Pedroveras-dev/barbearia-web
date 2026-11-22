import "server-only";

import type { CleanupRef } from "@/server/db/tenant-media";
import { isUuid } from "@/server/db/shop-id";

import { MEDIA_LIMITS, type MediaService } from "./contract";
import { audit, cleanNonPersonalText, cleanReference, failure, locked, mayManage, MediaFailure, settleRemovals, type MediaDeps } from "./service-shared";

type ConsentOperations = Pick<MediaService, "registerPhotoConsent" | "revokePhotoConsent">;

/**
 * Consent flows (MIDIA.md §3, 2 and 5; A06): only the owner registers and
 * revokes. A consent row is never edited or deleted; revocation fills the
 * revocation fields once (trigger photo_consents_guard). Revoking unpublishes
 * in the same transaction and deletes the PUBLIC copy; the private master stays.
 */
export function consentOperations(deps: MediaDeps): ConsentOperations {
  return {
    async registerPhotoConsent(actor, input, now) {
      if (!mayManage(actor)) return failure("forbidden");
      if (!isUuid(input.mediaId)) return failure("not_found");
      const reference = cleanReference(input.reference);
      if (input.confirmed !== true || reference === null) return failure("invalid_input");
      const result = await locked(actor, async (media, tx) => {
        const photo = await media.findPhoto(input.mediaId);
        if (!photo) throw new MediaFailure("not_found");
        // One active consent per photo (also a partial unique index); a second one is refused.
        if (await media.hasActiveConsent(photo.id)) throw new MediaFailure("invalid_input");
        await media.insertConsent({ mediaId: photo.id, reference, registeredBy: actor.userId, now });
        await audit(tx, actor, "media.consent_registered", `foto:${photo.id}`, now, "escopo=showcase");
      });
      return result.ok ? { ok: true, data: undefined } : result;
    },

    async revokePhotoConsent(actor, input, now) {
      if (!mayManage(actor)) return failure("forbidden");
      if (!isUuid(input.mediaId)) return failure("not_found");
      const reason = cleanNonPersonalText(input.reason, MEDIA_LIMITS.revokeReasonMax);
      if (reason === null) return failure("invalid_input");
      const result = await locked(actor, async (media, tx) => {
        const photo = await media.findPhoto(input.mediaId);
        if (!photo) throw new MediaFailure("not_found");
        if (!(await media.hasActiveConsent(photo.id))) throw new MediaFailure("invalid_input");
        const refs: CleanupRef[] = [];
        if (photo.publicKey !== null) {
          await media.setPublicKey(photo.id, null, now);
          refs.push(await media.addCleanup({ bucket: "public", key: photo.publicKey, reason: "remove", now }));
        }
        if (!(await media.revokeConsent({ mediaId: photo.id, revokedBy: actor.userId, reason, now }))) throw new MediaFailure("invalid_input");
        // The free-text reason stays in photo_consents only; the audit gets no personal data.
        await audit(tx, actor, "media.consent_revoked", `foto:${photo.id}`, now, refs.length > 0 ? "copia_publica_removida" : "sem_copia_publica");
        return refs;
      });
      if (!result.ok) return result;
      await settleRemovals(deps.storage(), actor, result.data);
      return { ok: true, data: undefined };
    },
  };
}
