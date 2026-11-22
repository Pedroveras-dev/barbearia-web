import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { saveHaircut } from "@/features/haircuts/server/catalog";
import { getDb } from "@/server/db/client";
import { mediaService as service } from "@/server/media";

import { gradient } from "../support/media-images";
import { mediaRow, mediaShop, photosOf, resetMediaDir, T0, unwrap, type MediaShop } from "./media-fixtures";

/** Error message raised by the database for a statement (triggers raise by name). */
async function dbError(statement: ReturnType<typeof sql>): Promise<string> {
  try {
    await getDb().execute(statement);
    return "no error";
  } catch (error) {
    const cause = error instanceof Error && error.cause instanceof Error ? error.cause : error;
    return cause instanceof Error ? cause.message : String(cause);
  }
}

async function uploaded(shop: MediaShop) {
  const bytes = await gradient(900, 700);
  return unwrap(await service.uploadHaircutPhoto(shop.ownerSession, { haircutId: shop.haircutId, kind: "after", alt: "Foto fictícia", bytes }, T0)).mediaId;
}

describe("database guards for photos and consents (real PostgreSQL)", () => {
  let a: MediaShop;

  beforeEach(async () => {
    await resetMediaDir();
    a = await mediaShop("a");
  });

  it("a public key without an active consent is refused by the database itself", async () => {
    const mediaId = await uploaded(a);
    const forged = `shops/${a.id}/vitrine/${"a".repeat(32)}.webp`;
    expect(await dbError(sql`update media_assets set public_key = ${forged} where id = ${mediaId}`)).toBe("consent_required");
    expect((await mediaRow(mediaId))?.public_key).toBeNull();
    expect((await photosOf(a)).map((p) => p.source.type)).toEqual(["demo"]);
    expect(await dbError(sql`delete from media_assets where id = ${mediaId}`)).toBe("media_assets_no_delete");
  });

  it("a consent can never be deleted or edited; only revoked once, after unpublishing", async () => {
    const mediaId = await uploaded(a);
    unwrap(await service.registerPhotoConsent(a.ownerSession, { mediaId, reference: "termo nº 1", confirmed: true }, T0));
    unwrap(await service.publishPhoto(a.ownerSession, { mediaId }, T0));
    const owner = a.ownerSession.userId;

    expect(await dbError(sql`delete from photo_consents where media_id = ${mediaId}`)).toBe("photo_consents_no_delete");
    expect(await dbError(sql`update photo_consents set reference = 'trocado' where media_id = ${mediaId}`)).toBe("photo_consents_only_revocation");
    expect(await dbError(sql`update photo_consents set registered_at = now() where media_id = ${mediaId}`)).toBe("photo_consents_only_revocation");
    // Revoking while the public copy is still referenced is refused.
    expect(await dbError(sql`update photo_consents set revoked_at = now(), revoked_by = ${owner}, revoke_reason = 'x' where media_id = ${mediaId}`)).toBe("unpublish_first");

    unwrap(await service.revokePhotoConsent(a.ownerSession, { mediaId, reason: "Pedido do cliente" }, T0));
    expect(await dbError(sql`update photo_consents set revoke_reason = 'outro motivo' where media_id = ${mediaId}`)).toBe("photo_consents_only_revocation");
    expect(await dbError(sql`update photo_consents set revoked_at = null, revoked_by = null, revoke_reason = null where media_id = ${mediaId}`)).toBe("photo_consents_only_revocation");
    expect(await dbError(sql`delete from photo_consents where media_id = ${mediaId}`)).toBe("photo_consents_no_delete");
    const rows = (await getDb().execute(sql`select reference, revoke_reason from photo_consents where media_id = ${mediaId}`)).rows;
    expect(rows).toEqual([{ reference: "termo nº 1", revoke_reason: "Pedido do cliente" }]);
  });

  it("the demo seed (saveHaircut) never deletes or overwrites a slot holding an upload", async () => {
    const mediaId = await uploaded(a);
    const again = await saveHaircut(a.id, {
      slug: "corte-teste",
      name: "Renomeado pelo seed (fictício)",
      status: "published",
      position: 1,
      photos: [
        { kind: "cover", asset: "demo:degrade-capa", alt: "Capa de demonstração" },
        { kind: "after", asset: "demo:degrade-depois", alt: "Depois de demonstração" },
      ],
    });
    expect(again).toMatchObject({ ok: true, data: { id: a.haircutId, created: false } });
    const slots = (await getDb().execute(sql`select kind, asset, media_id from haircut_photos where haircut_id = ${a.haircutId} order by kind`)).rows;
    expect(slots).toEqual([
      { kind: "after", asset: null, media_id: mediaId },
      { kind: "cover", asset: "demo:degrade-capa", media_id: null },
    ]);
    expect((await mediaRow(mediaId))?.state).toBe("ready");

    // Seed with no photos at all: demo rows go, the upload stays.
    expect((await saveHaircut(a.id, { slug: "corte-teste", name: "Sem fotos", status: "published", position: 1, photos: [] })).ok).toBe(true);
    const left = (await getDb().execute(sql`select kind, media_id from haircut_photos where haircut_id = ${a.haircutId}`)).rows;
    expect(left).toEqual([{ kind: "after", media_id: mediaId }]);
  });
});
