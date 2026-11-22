import { randomUUID } from "node:crypto";

import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { getDb } from "@/server/db/client";
import { mediaPublicReads, mediaService } from "@/server/media";
import { servePrivateObject, servePublicObject } from "@/server/media/local-serving";

import { solid } from "../support/media-images";
import { expectCode, mediaShop, photosOf, T0 } from "./media-fixtures";

// This file runs WITHOUT media storage (the fixtures set it; it is removed
// before anything reads the configuration, which is cached per test file).
delete process.env.MEDIA_STORAGE;

describe("media storage not configured (MEDIA_STORAGE unset)", () => {
  it("mutations answer storage_unconfigured; public reads show no upload or logo; local routes 404", async () => {
    const a = await mediaShop("a");
    const bytes = await solid(800, 600);
    expectCode(await mediaService.uploadHaircutPhoto(a.ownerSession, { haircutId: a.haircutId, kind: "after", alt: "x", bytes }, T0), "storage_unconfigured");
    expectCode(await mediaService.uploadLogo(a.ownerSession, { bytes }, T0), "storage_unconfigured");
    expectCode(await mediaService.publishPhoto(a.ownerSession, { mediaId: randomUUID() }, T0), "storage_unconfigured");

    // A published, consented photo and a logo already in the database (e.g. storage removed later).
    const photoId = randomUUID();
    const logoId = randomUUID();
    const owner = a.ownerSession.userId;
    await getDb().execute(sql`insert into media_assets (id, shop_id, purpose, private_key, width, height, bytes, created_by, created_at, updated_at)
      values (${photoId}, ${a.id}, 'haircut_photo', ${`shops/${a.id}/originais/${photoId}.webp`}, 800, 600, 10, ${owner}, now(), now())`);
    await getDb().execute(sql`insert into photo_consents (shop_id, media_id, scope, reference, registered_by, registered_at)
      values (${a.id}, ${photoId}, 'showcase', 'termo nº 9', ${owner}, now())`);
    await getDb().execute(sql`update media_assets set public_key = ${`shops/${a.id}/vitrine/${"b".repeat(32)}.webp`} where id = ${photoId}`);
    await getDb().execute(sql`insert into haircut_photos (shop_id, haircut_id, kind, media_id, alt) values (${a.id}, ${a.haircutId}, 'after', ${photoId}, 'Foto fictícia')`);
    await getDb().execute(sql`insert into media_assets (id, shop_id, purpose, public_key, width, height, bytes, created_by, created_at, updated_at)
      values (${logoId}, ${a.id}, 'logo', ${`shops/${a.id}/logo/${"c".repeat(32)}.webp`}, 64, 64, 10, ${owner}, now(), now())`);

    expect((await photosOf(a)).map((p) => p.source.type)).toEqual(["demo"]);
    expect(await mediaPublicReads.getLogo(a.id)).toBeNull();
    const panel = await mediaService.loadPanelPhotos(a.ownerSession, a.haircutId, T0);
    expect(panel.ok && panel.data.find((p) => p.kind === "after")).toMatchObject({ status: "published", preview: null, publicUrl: null });
    expect((await servePublicObject({ shopId: a.id, segments: ["shops", a.id, "logo", `${"c".repeat(32)}.webp`] })).status).toBe(404);
    expect((await servePrivateObject({ shopId: a.id, mediaId: photoId, exp: "9999999999", sig: "0".repeat(64), now: T0 })).status).toBe(404);
  });
});
