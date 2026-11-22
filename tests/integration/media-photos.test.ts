import { sql } from "drizzle-orm";
import sharp from "sharp";
import { beforeEach, describe, expect, it } from "vitest";

import { loadHaircut } from "@/features/haircuts/server/catalog";
import { getDb } from "@/server/db/client";
import { tenantDb } from "@/server/db/tenant";
import { mediaService as service } from "@/server/media";

import { gradient, jpegWithMetadata, solid } from "../support/media-images";
import { barberOf, envStorage, expectCode, mediaRow, mediaShop, photosOf, resetMediaDir, storedKeys, T0, unwrap, type MediaShop } from "./media-fixtures";

const reference = "termo em papel nº 12";

async function upload(shop: MediaShop, kind: "cover" | "before" | "after" = "after", bytes?: Uint8Array) {
  return service.uploadHaircutPhoto(shop.ownerSession, { haircutId: shop.haircutId, kind, alt: "Corte degradê visto de lado (fictício)", bytes: bytes ?? (await gradient(1200, 900)) }, T0);
}

async function consented(shop: MediaShop, kind: "cover" | "before" | "after" = "after") {
  const { mediaId } = unwrap(await upload(shop, kind));
  unwrap(await service.registerPhotoConsent(shop.ownerSession, { mediaId, reference, confirmed: true }, T0));
  return mediaId;
}

const audits = async (shopId: string) =>
  (await getDb().execute(sql`select action, target_ref, reason from audit_events where shop_id = ${shopId} and action like 'media.%' order by created_at, action`)).rows;

describe("photo upload, consent and publication (real PostgreSQL, local storage)", () => {
  let a: MediaShop;
  let b: MediaShop;

  beforeEach(async () => {
    await resetMediaDir();
    a = await mediaShop("a");
    b = await mediaShop("b");
  });

  it("upload stores only a reprocessed private master; nothing becomes public", async () => {
    const input = await jpegWithMetadata(1600, 1000);
    const { mediaId } = unwrap(await upload(a, "after", input));
    const row = await mediaRow(mediaId);
    expect(row).toMatchObject({ state: "ready", private_key: `shops/${a.id}/originais/${mediaId}.webp`, public_key: null });
    expect(await storedKeys("private")).toEqual([`shops/${a.id}/originais/${mediaId}.webp`]);
    expect(await storedKeys("public")).toEqual([]);
    const master = await envStorage().get("private", row?.private_key ?? "");
    expect(master).not.toBeNull();
    expect(Buffer.from(master ?? []).equals(input)).toBe(false);
    const meta = await sharp(master ?? Buffer.alloc(0)).metadata();
    expect([meta.format, meta.width, meta.height, meta.exif, meta.icc]).toEqual(["webp", 1000, 1600, undefined, undefined]);
    // Not public: only the demo cover is shown.
    expect((await photosOf(a)).map((p) => p.source.type)).toEqual(["demo"]);
    expect(await audits(a.id)).toEqual([{ action: "media.photo_uploaded", target_ref: `foto:${mediaId}`, reason: "tipo=after" }]);
  });

  it("validates inputs and images before storing anything", async () => {
    const bad = { haircutId: a.haircutId, kind: "after" as const, alt: "ok", bytes: await solid(800, 600) };
    expectCode(await service.uploadHaircutPhoto(a.ownerSession, { ...bad, alt: "   " }, T0), "invalid_input");
    expectCode(await service.uploadHaircutPhoto(a.ownerSession, { ...bad, alt: "x".repeat(201) }, T0), "invalid_input");
    expectCode(await service.uploadHaircutPhoto(a.ownerSession, { ...bad, kind: "side" as never }, T0), "invalid_input");
    expectCode(await service.uploadHaircutPhoto(a.ownerSession, { ...bad, bytes: Buffer.from("<svg/>") }, T0), "invalid_image");
    expectCode(await service.uploadHaircutPhoto(a.ownerSession, { ...bad, bytes: new Uint8Array(8 * 1024 * 1024 + 1) }, T0), "too_large");
    expectCode(await service.uploadHaircutPhoto(a.ownerSession, { ...bad, haircutId: "not-a-uuid" }, T0), "not_found");
    expect(await storedKeys("private")).toEqual([]);
  });

  it("a demo slot is replaced; a slot holding an upload is slot_taken", async () => {
    const { mediaId } = unwrap(await upload(a, "cover"));
    expectCode(await upload(a, "cover"), "slot_taken");
    const panel = unwrap(await service.loadPanelPhotos(a.ownerSession, a.haircutId, T0));
    expect(panel.map((p) => [p.kind, p.status, p.mediaId])).toEqual([["cover", "needs_consent", mediaId]]);
    expect(await storedKeys("private")).toHaveLength(1);
  });

  it("publishing needs an active consent; the public object is a new reprocessed copy", async () => {
    const input = await gradient(3000, 2000);
    const { mediaId } = unwrap(await upload(a, "after", input));
    expectCode(await service.publishPhoto(a.ownerSession, { mediaId }, T0), "consent_required");
    expect(await storedKeys("public")).toEqual([]);

    expectCode(await service.registerPhotoConsent(a.ownerSession, { mediaId, reference, confirmed: false }, T0), "invalid_input");
    for (const bad of ["", "x".repeat(121), "cliente 85999998888", "maria@example.test"]) {
      expectCode(await service.registerPhotoConsent(a.ownerSession, { mediaId, reference: bad, confirmed: true }, T0), "invalid_input");
    }
    unwrap(await service.registerPhotoConsent(a.ownerSession, { mediaId, reference, confirmed: true }, T0));
    expectCode(await service.registerPhotoConsent(a.ownerSession, { mediaId, reference: "outro termo", confirmed: true }, T0), "invalid_input");

    const { publicUrl } = unwrap(await service.publishPhoto(a.ownerSession, { mediaId }, T0));
    expectCode(await service.publishPhoto(a.ownerSession, { mediaId }, T0), "already_published");
    const row = await mediaRow(mediaId);
    expect(row?.public_key).toMatch(new RegExp(`^shops/${a.id}/vitrine/[0-9a-f]{32}\\.webp$`));
    expect(publicUrl).toBe(`/midia/${row?.public_key}`);
    const copy = await envStorage().get("public", row?.public_key ?? "");
    const meta = await sharp(copy ?? Buffer.alloc(0)).metadata();
    expect([meta.format, meta.width, meta.height, meta.exif]).toEqual(["webp", 1600, 1067, undefined]);
    // The uploaded bytes appear nowhere in storage.
    for (const bucket of ["private", "public"] as const) {
      for (const key of await storedKeys(bucket)) expect(Buffer.from((await envStorage().get(bucket, key)) ?? []).equals(input)).toBe(false);
    }

    expect(await photosOf(a)).toEqual([
      { haircutId: a.haircutId, kind: "after", alt: "Corte degradê visto de lado (fictício)", source: { type: "media", url: publicUrl, width: 1600, height: 1067 } },
      { haircutId: a.haircutId, kind: "cover", alt: "Ilustração de demonstração", source: { type: "demo", asset: "demo:corte-classico" } },
    ]);
    expect(await loadHaircut(a.id, "corte-teste")).toMatchObject({ status: "ok" });
  });

  it("revoking removes it from the showcase at once and deletes only the public copy", async () => {
    const mediaId = await consented(a);
    const first = unwrap(await service.publishPhoto(a.ownerSession, { mediaId }, T0));
    const firstKey = (await mediaRow(mediaId))?.public_key ?? "";
    expectCode(await service.revokePhotoConsent(a.ownerSession, { mediaId, reason: "" }, T0), "invalid_input");
    unwrap(await service.revokePhotoConsent(a.ownerSession, { mediaId, reason: "Cliente pediu para retirar" }, T0));

    expect((await photosOf(a)).map((p) => p.source.type)).toEqual(["demo"]);
    expect(await envStorage().get("public", firstKey)).toBeNull();
    expect(await storedKeys("private")).toEqual([`shops/${a.id}/originais/${mediaId}.webp`]);
    const consent = (await getDb().execute(sql`select revoked_at = ${T0.toISOString()}::timestamptz as at_t0, revoked_by, revoke_reason, reference from photo_consents where media_id = ${mediaId}`)).rows;
    expect(consent).toEqual([{ at_t0: true, revoked_by: a.ownerSession.userId, revoke_reason: "Cliente pediu para retirar", reference }]);
    expectCode(await service.publishPhoto(a.ownerSession, { mediaId }, T0), "consent_required");
    expectCode(await service.revokePhotoConsent(a.ownerSession, { mediaId, reason: "de novo" }, T0), "invalid_input");

    // New consent → new public key; the old URL stays gone.
    unwrap(await service.registerPhotoConsent(a.ownerSession, { mediaId, reference: "termo nº 13", confirmed: true }, T0));
    const second = unwrap(await service.publishPhoto(a.ownerSession, { mediaId }, T0));
    expect(second.publicUrl).not.toBe(first.publicUrl);
    expect(await envStorage().get("public", firstKey)).toBeNull();
    expect(await storedKeys("public")).toHaveLength(1);
    const panel = unwrap(await service.loadPanelPhotos(a.ownerSession, a.haircutId, T0));
    expect(panel.find((p) => p.kind === "after")).toMatchObject({ status: "published", publicUrl: second.publicUrl, consent: { reference: "termo nº 13", registeredBy: "dono" } });
  });

  it("unpublish keeps consent and master; delete removes both objects and frees the slot", async () => {
    const mediaId = await consented(a);
    unwrap(await service.publishPhoto(a.ownerSession, { mediaId }, T0));
    unwrap(await service.unpublishPhoto(a.ownerSession, { mediaId }, T0));
    expectCode(await service.unpublishPhoto(a.ownerSession, { mediaId }, T0), "not_published");
    expect(await storedKeys("public")).toEqual([]);
    expect(unwrap(await service.loadPanelPhotos(a.ownerSession, a.haircutId, T0)).find((p) => p.kind === "after")?.status).toBe("authorized");

    unwrap(await service.publishPhoto(a.ownerSession, { mediaId }, T0));
    unwrap(await service.deletePhoto(a.ownerSession, { mediaId }, T0));
    expect(await storedKeys("public")).toEqual([]);
    expect(await storedKeys("private")).toEqual([]);
    expect(await mediaRow(mediaId)).toMatchObject({ state: "deleted", public_key: null });
    expect(new Date(String((await mediaRow(mediaId))?.deleted_at))).toEqual(T0);
    expect((await photosOf(a)).map((p) => p.kind)).toEqual(["cover"]);
    expectCode(await service.deletePhoto(a.ownerSession, { mediaId }, T0), "not_found");
    unwrap(await upload(a)); // slot is free again
    const actions = (await audits(a.id)).map((row) => row.action);
    expect(actions).toEqual(expect.arrayContaining(["media.photo_published", "media.photo_unpublished", "media.photo_deleted", "media.consent_registered"]));
  });

  it("panel: statuses, signed preview after the owner check, never object keys", async () => {
    const mediaId = await consented(a, "before");
    const panel = unwrap(await service.loadPanelPhotos(a.ownerSession, a.haircutId, T0));
    expect(panel.map((p) => [p.kind, p.status])).toEqual([["cover", "demo"], ["before", "authorized"]]);
    const before = panel[1];
    expect(before?.preview).toMatchObject({ type: "signed", expiresAt: new Date(T0.getTime() + 300_000) });
    expect(before?.preview?.type === "signed" && before.preview.url).toMatch(new RegExp(`^/api/painel/midia/${mediaId}\\?exp=\\d+&sig=[0-9a-f]{64}$`));
    expect(before?.consent).toEqual({ reference, registeredAt: T0, registeredBy: "dono" });
    expect(JSON.stringify(panel)).not.toContain("originais");
    expectCode(await service.loadPanelPhotos(a.ownerSession, "00000000-0000-4000-8000-000000000000", T0), "not_found");
  });

  it("A/B isolation: A's owner can do nothing with B's photos", async () => {
    const ofB = await consented(b);
    unwrap(await service.publishPhoto(b.ownerSession, { mediaId: ofB }, T0));
    const asA = a.ownerSession;
    expectCode(await service.uploadHaircutPhoto(asA, { haircutId: b.haircutId, kind: "before", alt: "x", bytes: await solid(800, 600) }, T0), "not_found");
    expectCode(await service.registerPhotoConsent(asA, { mediaId: ofB, reference, confirmed: true }, T0), "not_found");
    expectCode(await service.publishPhoto(asA, { mediaId: ofB }, T0), "not_found");
    expectCode(await service.unpublishPhoto(asA, { mediaId: ofB }, T0), "not_found");
    expectCode(await service.revokePhotoConsent(asA, { mediaId: ofB, reason: "x" }, T0), "not_found");
    expectCode(await service.deletePhoto(asA, { mediaId: ofB }, T0), "not_found");
    expectCode(await service.loadPanelPhotos(asA, b.haircutId, T0), "not_found");
    // B intact and only B shows it; A's photosOf never returns B's photos.
    expect((await photosOf(b)).map((p) => p.source.type)).toEqual(["media", "demo"]);
    expect((await photosOf(a)).map((p) => p.source.type)).toEqual(["demo"]);
    expect(await tenantDb(a.id).haircuts.photosOf([b.haircutId])).toEqual([]);
    expect(await storedKeys("public")).toHaveLength(1);
  });

  it("barbers and deactivated owners are forbidden everywhere", async () => {
    const mediaId = await consented(a);
    const barber = await barberOf(a);
    const bytes = await solid(800, 600);
    const calls = (actor: typeof barber) => [
      service.uploadHaircutPhoto(actor, { haircutId: a.haircutId, kind: "before", alt: "x", bytes }, T0),
      service.registerPhotoConsent(actor, { mediaId, reference, confirmed: true }, T0),
      service.revokePhotoConsent(actor, { mediaId, reason: "x" }, T0),
      service.publishPhoto(actor, { mediaId }, T0),
      service.unpublishPhoto(actor, { mediaId }, T0),
      service.deletePhoto(actor, { mediaId }, T0),
      service.loadPanelPhotos(actor, a.haircutId, T0),
      service.uploadLogo(actor, { bytes }, T0),
      service.removeLogo(actor, T0),
    ];
    for (const result of await Promise.all(calls(barber))) expectCode(result, "forbidden");
    // A barber session claiming to be owner is still refused (role re-read in the database).
    for (const result of await Promise.all(calls({ ...barber, role: "owner" }))) expectCode(result, "forbidden");

    // Second owner keeps the shop with an active owner; then the first one is deactivated.
    await getDb().execute(sql`insert into users (shop_id, username, role, active) values (${a.id}, 'dono2', 'owner', true)`);
    await getDb().execute(sql`update users set active = false where id = ${a.ownerSession.userId}`);
    for (const result of await Promise.all(calls(a.ownerSession))) expectCode(result, "forbidden");
    expect(await mediaRow(mediaId)).toMatchObject({ state: "ready", public_key: null });
  });
});
