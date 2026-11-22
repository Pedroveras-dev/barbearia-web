import { sql } from "drizzle-orm";
import sharp from "sharp";
import { beforeEach, describe, expect, it } from "vitest";

import { getDb } from "@/server/db/client";
import { mediaPublicReads, mediaService as service } from "@/server/media";
import { servePrivateObject, servePublicObject } from "@/server/media/local-serving";

import { gradient, solid, transparentPng } from "../support/media-images";
import { expectCode, later, mediaShop, resetMediaDir, storedKeys, T0, unwrap, type MediaShop } from "./media-fixtures";

const segments = (url: string) => url.replace(/^\/midia\//, "").split("/");

function signedParts(url: string) {
  const parsed = new URL(url, "http://a.barbearia.test");
  const mediaId = parsed.pathname.split("/").at(-1) ?? "";
  return { mediaId, exp: parsed.searchParams.get("exp"), sig: parsed.searchParams.get("sig") };
}

describe("logo (real PostgreSQL, local storage)", () => {
  let a: MediaShop;
  let b: MediaShop;

  beforeEach(async () => {
    await resetMediaDir();
    a = await mediaShop("a");
    b = await mediaShop("b");
  });

  it("upload, replace and remove; public read of the host's shop only", async () => {
    expectCode(await service.uploadLogo(a.ownerSession, { bytes: await solid(50, 50) }, T0), "invalid_image");
    expect(await mediaPublicReads.getLogo(a.id)).toBeNull();

    const first = unwrap(await service.uploadLogo(a.ownerSession, { bytes: await transparentPng(1000, 800) }, T0));
    expect(first.publicUrl).toMatch(new RegExp(`^/midia/shops/${a.id}/logo/[0-9a-f]{32}\\.webp$`));
    expect(await mediaPublicReads.getLogo(a.id)).toEqual({ url: first.publicUrl, width: 512, height: 410 });
    expect(await mediaPublicReads.getLogo(b.id)).toBeNull();

    const second = unwrap(await service.uploadLogo(a.ownerSession, { bytes: await solid(300, 300) }, later(1000)));
    expect(second.publicUrl).not.toBe(first.publicUrl);
    expect(await storedKeys("public")).toEqual([second.publicUrl.replace(/^\/midia\//, "")]);
    const states = (await getDb().execute(sql`select state from media_assets where shop_id = ${a.id} and purpose = 'logo' order by created_at`)).rows;
    expect(states).toEqual([{ state: "deleted" }, { state: "ready" }]);

    unwrap(await service.removeLogo(a.ownerSession, T0));
    expect(await mediaPublicReads.getLogo(a.id)).toBeNull();
    expect(await storedKeys("public")).toEqual([]);
    expectCode(await service.removeLogo(a.ownerSession, T0), "not_found");
    const audits = (await getDb().execute(sql`select action from audit_events where shop_id = ${a.id} and action like 'media.logo%' order by created_at, action`)).rows;
    // Ordered by instant, then name: removal and first upload at T0, the replacement at T0 + 1 s.
    expect(audits.map((row) => row.action)).toEqual(["media.logo_removed", "media.logo_updated", "media.logo_updated"]);
  });
});

describe("local serving routes (functions behind /midia and /api/painel/midia)", () => {
  let a: MediaShop;
  let b: MediaShop;

  beforeEach(async () => {
    await resetMediaDir();
    a = await mediaShop("a");
    b = await mediaShop("b");
  });

  async function published(shop: MediaShop) {
    const bytes = await gradient(900, 700);
    const { mediaId } = unwrap(await service.uploadHaircutPhoto(shop.ownerSession, { haircutId: shop.haircutId, kind: "after", alt: "Foto fictícia", bytes }, T0));
    unwrap(await service.registerPhotoConsent(shop.ownerSession, { mediaId, reference: "termo nº 3", confirmed: true }, T0));
    const { publicUrl } = unwrap(await service.publishPhoto(shop.ownerSession, { mediaId }, T0));
    return { mediaId, publicUrl };
  }

  it("public objects: only keys of the host's shop, with safe headers", async () => {
    const { publicUrl } = await published(a);
    const ok = await servePublicObject({ shopId: a.id, segments: segments(publicUrl) });
    expect(ok.status).toBe(200);
    expect(ok.headers.get("content-type")).toBe("image/webp");
    expect(ok.headers.get("cache-control")).toBe("public, max-age=600");
    expect(ok.headers.get("x-content-type-options")).toBe("nosniff");
    expect((await sharp(Buffer.from(await ok.arrayBuffer())).metadata()).format).toBe("webp");

    expect((await servePublicObject({ shopId: b.id, segments: segments(publicUrl) })).status).toBe(404);
    const [privateKey] = await storedKeys("private");
    for (const path of [
      (privateKey ?? "").split("/"),
      ["shops", a.id, "vitrine", "..", "originais", "x.webp"],
      ["shops", a.id, "vitrine", "%2e%2e", "x.webp"],
      ["shops", a.id, "logo"],
      [],
    ]) {
      expect((await servePublicObject({ shopId: a.id, segments: path })).status).toBe(404);
    }
  });

  it("private master: signature only, bound to the host's shop and to the expiry", async () => {
    const { mediaId } = await published(a);
    const [slot] = unwrap(await service.loadPanelPhotos(a.ownerSession, a.haircutId, T0)).filter((p) => p.kind === "after");
    if (slot?.preview?.type !== "signed") throw new Error("expected a signed preview");
    const parts = signedParts(slot.preview.url);
    expect(parts.mediaId).toBe(mediaId);

    const ok = await servePrivateObject({ shopId: a.id, ...parts, now: later(1000) });
    expect(ok.status).toBe(200);
    expect(ok.headers.get("cache-control")).toBe("private, no-store");
    expect(ok.headers.get("x-content-type-options")).toBe("nosniff");

    // Same URL presented on B's host, expired, or tampered → 404.
    expect((await servePrivateObject({ shopId: b.id, ...parts, now: later(1000) })).status).toBe(404);
    expect((await servePrivateObject({ shopId: a.id, ...parts, now: slot.preview.expiresAt })).status).toBe(404);
    const flipped = `${parts.sig?.[0] === "0" ? "1" : "0"}${parts.sig?.slice(1) ?? ""}`;
    expect((await servePrivateObject({ shopId: a.id, ...parts, sig: flipped, now: later(1000) })).status).toBe(404);
    expect((await servePrivateObject({ shopId: a.id, ...parts, exp: String(Number(parts.exp) + 600), now: later(1000) })).status).toBe(404);
    expect((await servePrivateObject({ shopId: a.id, ...parts, mediaId: "00000000-0000-4000-8000-000000000000", now: later(1000) })).status).toBe(404);
    expect((await servePrivateObject({ shopId: a.id, ...parts, mediaId: "../../x", now: later(1000) })).status).toBe(404);

    // A's owner never gets a preview of B's photo; B's own signed URL fails on A's host.
    await published(b);
    expectCode(await service.loadPanelPhotos(a.ownerSession, b.haircutId, T0), "not_found");
    const [ofB] = unwrap(await service.loadPanelPhotos(b.ownerSession, b.haircutId, T0)).filter((p) => p.kind === "after");
    if (ofB?.preview?.type !== "signed") throw new Error("expected a signed preview");
    expect((await servePrivateObject({ shopId: a.id, ...signedParts(ofB.preview.url), now: later(1000) })).status).toBe(404);
    expect((await servePrivateObject({ shopId: b.id, ...signedParts(ofB.preview.url), now: later(1000) })).status).toBe(200);
  });

  it("after revocation the old public URL is gone; after deletion the signed URL is gone", async () => {
    const { mediaId, publicUrl } = await published(a);
    const [slot] = unwrap(await service.loadPanelPhotos(a.ownerSession, a.haircutId, T0)).filter((p) => p.kind === "after");
    if (slot?.preview?.type !== "signed") throw new Error("expected a signed preview");
    unwrap(await service.revokePhotoConsent(a.ownerSession, { mediaId, reason: "Pedido do cliente" }, T0));
    expect((await servePublicObject({ shopId: a.id, segments: segments(publicUrl) })).status).toBe(404);
    expect((await servePrivateObject({ shopId: a.id, ...signedParts(slot.preview.url), now: later(1000) })).status).toBe(200);
    unwrap(await service.deletePhoto(a.ownerSession, { mediaId }, T0));
    expect((await servePrivateObject({ shopId: a.id, ...signedParts(slot.preview.url), now: later(1000) })).status).toBe(404);
  });
});
