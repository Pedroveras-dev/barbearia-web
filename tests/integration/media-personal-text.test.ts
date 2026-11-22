import { beforeEach, describe, expect, it } from "vitest";

import { tenantDb } from "@/server/db/tenant";
import { mediaService as service } from "@/server/media";

import { gradient } from "../support/media-images";
import { expectCode, mediaRow, mediaShop, resetMediaDir, storedKeys, T0, unwrap, type MediaShop } from "./media-fixtures";

// Review of 22/11 (T10): free text that is kept forever or published must not
// carry obvious personal data; a haircut holding an upload cannot be deleted by any path.
describe("personal data in free text and haircut removal guard (real PostgreSQL)", () => {
  let a: MediaShop;

  beforeEach(async () => {
    await resetMediaDir();
    a = await mediaShop("a");
  });

  it("refuses a phone or e-mail in the alt text and in the revocation reason", async () => {
    const bytes = await gradient(1200, 900);
    const base = { haircutId: a.haircutId, kind: "after" as const, bytes };
    expectCode(await service.uploadHaircutPhoto(a.ownerSession, { ...base, alt: "Corte do cliente 85999998888" }, T0), "invalid_input");
    expectCode(await service.uploadHaircutPhoto(a.ownerSession, { ...base, alt: "Corte de fulano@example.test" }, T0), "invalid_input");
    expect(await storedKeys("private")).toEqual([]);

    const { mediaId } = unwrap(await service.uploadHaircutPhoto(a.ownerSession, { ...base, alt: "Degradê visto de lado (fictício)" }, T0));
    unwrap(await service.registerPhotoConsent(a.ownerSession, { mediaId, reference: "termo em papel nº 12", confirmed: true }, T0));
    expectCode(await service.revokePhotoConsent(a.ownerSession, { mediaId, reason: "Cliente pediu pelo WhatsApp 85999998888" }, T0), "invalid_input");
    expectCode(await service.revokePhotoConsent(a.ownerSession, { mediaId, reason: "Pedido por fulano@example.test" }, T0), "invalid_input");
    unwrap(await service.revokePhotoConsent(a.ownerSession, { mediaId, reason: "O cliente pediu para retirar" }, T0));
  });

  it("tenantDb.haircuts.remove refuses a haircut whose slot holds an uploaded photo", async () => {
    const { mediaId } = unwrap(
      await service.uploadHaircutPhoto(a.ownerSession, { haircutId: a.haircutId, kind: "after", alt: "Degradê (fictício)", bytes: await gradient(1200, 900) }, T0),
    );
    expect(await tenantDb(a.id).haircuts.remove(a.haircutId)).toBe(false);
    expect(await tenantDb(a.id).haircuts.findById(a.haircutId)).not.toBeNull();
    expect((await mediaRow(mediaId))?.state).toBe("ready");

    unwrap(await service.deletePhoto(a.ownerSession, { mediaId }, T0));
    expect(await tenantDb(a.id).haircuts.remove(a.haircutId)).toBe(true);
  });
});
