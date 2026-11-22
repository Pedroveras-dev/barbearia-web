import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { getDb } from "@/server/db/client";
import { runMediaCleanup } from "@/server/media/cleanup";
import { createMediaService } from "@/server/media/service";

import { gradient } from "../support/media-images";
import {
  cleanupRows,
  envStorage,
  expectCode,
  faultyStorage,
  later,
  MIN,
  mediaShop,
  photosOf,
  resetMediaDir,
  storedKeys,
  T0,
  unwrap,
  type MediaShop,
} from "./media-fixtures";

const mediaCount = async () => ((await getDb().execute(sql`select count(*)::int as n from media_assets`)).rows[0] as { n: number }).n;
const slots = async (shop: MediaShop) =>
  (await getDb().execute(sql`select kind, asset is not null as demo from haircut_photos where haircut_id = ${shop.haircutId} order by kind`)).rows;

describe("interruptions, retries and cleanup (real PostgreSQL, local storage)", () => {
  let a: MediaShop;
  let fake: ReturnType<typeof faultyStorage>;
  let service: ReturnType<typeof createMediaService>;
  let bytes: Buffer;

  beforeEach(async () => {
    await resetMediaDir();
    a = await mediaShop("a");
    fake = faultyStorage(envStorage());
    service = createMediaService({ storage: () => fake.storage });
    bytes = await gradient(900, 700);
  });

  const upload = (kind: "cover" | "after" = "after") =>
    service.uploadHaircutPhoto(a.ownerSession, { haircutId: a.haircutId, kind, alt: "Foto fictícia", bytes }, T0);

  async function publishable() {
    const { mediaId } = unwrap(await upload());
    unwrap(await service.registerPhotoConsent(a.ownerSession, { mediaId, reference: "termo nº 7", confirmed: true }, T0));
    return mediaId;
  }

  it("storage fails before writing: nothing referenced, pending row cleaned after the grace period, retry works", async () => {
    fake.faults.put = "before";
    expectCode(await upload("cover"), "storage_unavailable");
    expect(await mediaCount()).toBe(0);
    expect(await slots(a)).toEqual([{ kind: "cover", demo: true }]);
    expect(await cleanupRows()).toMatchObject([{ bucket: "private", reason: "pending", attempts: 0 }]);

    expect(await runMediaCleanup({ now: later(14 * MIN), storage: fake.storage })).toMatchObject({ removed: 0, failed: 0 });
    expect(await runMediaCleanup({ now: later(15 * MIN), storage: fake.storage })).toMatchObject({ removed: 1, failed: 0 });
    expect(await cleanupRows()).toEqual([]);

    fake.faults.put = null;
    const { mediaId } = unwrap(await upload("cover"));
    expect(await storedKeys("private")).toEqual([`shops/${a.id}/originais/${mediaId}.webp`]);
    expect(await slots(a)).toEqual([{ kind: "cover", demo: false }]);
  });

  it("object written but the store reports failure: the orphan is removed by the cleanup", async () => {
    fake.faults.put = "after";
    expectCode(await upload(), "storage_unavailable");
    expect(await storedKeys("private")).toHaveLength(1);
    expect(await mediaCount()).toBe(0);
    await runMediaCleanup({ now: later(16 * MIN), storage: fake.storage });
    expect(await storedKeys("private")).toEqual([]);
    expect(await cleanupRows()).toEqual([]);
  });

  it("object written but the transaction cannot conclude: nothing referenced, object removed at once", async () => {
    await getDb().execute(sql`insert into users (shop_id, username, role, active) values (${a.id}, 'dono2', 'owner', true)`);
    fake.faults.onPut = async () => {
      await getDb().execute(sql`update users set active = false where id = ${a.ownerSession.userId}`);
    };
    expectCode(await upload(), "forbidden");
    expect(await mediaCount()).toBe(0);
    // The finalizing transaction rolled back, so the stored object is referenced by nothing: deleted right away.
    expect(await storedKeys("private")).toEqual([]);
    expect(await cleanupRows()).toEqual([]);
  });

  it("delete fails right after a rolled-back finalization: the pending row stays and the cleanup removes the orphan", async () => {
    await getDb().execute(sql`insert into users (shop_id, username, role, active) values (${a.id}, 'dono2', 'owner', true)`);
    fake.faults.onPut = async () => {
      await getDb().execute(sql`update users set active = false where id = ${a.ownerSession.userId}`);
    };
    fake.faults.delete = true;
    expectCode(await upload(), "forbidden");
    expect(await storedKeys("private")).toHaveLength(1);
    expect(await cleanupRows()).toMatchObject([{ reason: "pending", attempts: 1 }]);
    fake.faults.delete = false;
    await runMediaCleanup({ now: later(16 * MIN), storage: fake.storage });
    expect(await storedKeys("private")).toEqual([]);
    expect(await cleanupRows()).toEqual([]);
  });

  it("haircut deleted while uploading: not_found and the object is removed at once", async () => {
    fake.faults.onPut = async () => {
      await getDb().execute(sql`delete from haircuts where id = ${a.haircutId}`);
    };
    expectCode(await upload(), "not_found");
    expect(await mediaCount()).toBe(0);
    expect(await storedKeys("private")).toEqual([]);
    expect(await cleanupRows()).toEqual([]);
  });

  it("cleanup took the pending row before the finalization: the finalization aborts, nothing referenced", async () => {
    fake.faults.onPut = async () => {
      await runMediaCleanup({ now: later(16 * MIN), storage: envStorage() });
    };
    expectCode(await upload(), "storage_unavailable");
    expect(await mediaCount()).toBe(0);
    expect(await storedKeys("private")).toEqual([]);
    expect(await slots(a)).toEqual([{ kind: "cover", demo: true }]);
  });

  it("a locked row (finalization in progress) is skipped by the cleanup", async () => {
    fake.faults.put = "after";
    expectCode(await upload(), "storage_unavailable");
    await getDb().transaction(async (tx) => {
      await tx.execute(sql`select id from media_object_cleanup for update`);
      expect(await runMediaCleanup({ now: later(16 * MIN), storage: fake.storage })).toMatchObject({ removed: 0 });
    });
    expect(await runMediaCleanup({ now: later(16 * MIN), storage: fake.storage })).toMatchObject({ removed: 1 });
  });

  it("delete failure after unpublish: the photo leaves at once, the row keeps the attempts and is retried later", async () => {
    const mediaId = await publishable();
    unwrap(await service.publishPhoto(a.ownerSession, { mediaId }, T0));
    const [publicKey] = await storedKeys("public");
    fake.faults.delete = true;
    unwrap(await service.unpublishPhoto(a.ownerSession, { mediaId }, T0));
    expect((await photosOf(a)).map((p) => p.source.type)).toEqual(["demo"]);
    expect(await storedKeys("public")).toEqual([publicKey]);
    expect(await cleanupRows()).toEqual([{ bucket: "public", object_key: publicKey, reason: "remove", attempts: 1 }]);

    expect(await runMediaCleanup({ now: later(MIN), storage: fake.storage })).toMatchObject({ removed: 0, failed: 1 });
    expect(await cleanupRows()).toMatchObject([{ attempts: 2 }]);
    fake.faults.delete = false;
    expect(await runMediaCleanup({ now: later(2 * MIN), storage: fake.storage })).toMatchObject({ removed: 1, failed: 0 });
    expect(await storedKeys("public")).toEqual([]);
    expect(await cleanupRows()).toEqual([]);
  });

  it("publish fails to store the copy: nothing public; a retry uses a new key", async () => {
    const mediaId = await publishable();
    fake.faults.put = "before";
    expectCode(await service.publishPhoto(a.ownerSession, { mediaId }, T0), "storage_unavailable");
    expect((await photosOf(a)).map((p) => p.source.type)).toEqual(["demo"]);
    const [pending] = await cleanupRows();
    fake.faults.put = null;
    const { publicUrl } = unwrap(await service.publishPhoto(a.ownerSession, { mediaId }, T0));
    expect(publicUrl).not.toContain(pending?.object_key ?? "none");
    expect((await photosOf(a)).map((p) => p.source.type)).toEqual(["media", "demo"]);
  });

  it("master missing in storage: publish refuses with storage_unavailable", async () => {
    const mediaId = await publishable();
    fake.faults.get = true;
    expectCode(await service.publishPhoto(a.ownerSession, { mediaId }, T0), "storage_unavailable");
  });

  it("two concurrent publishes of one photo: exactly one public key, the other already_published", async () => {
    const mediaId = await publishable();
    const results = await Promise.all([service.publishPhoto(a.ownerSession, { mediaId }, T0), service.publishPhoto(a.ownerSession, { mediaId }, T0)]);
    expect(results.map((r) => (r.ok ? "ok" : r.error.code)).sort()).toEqual(["already_published", "ok"]);
    const keys = (await getDb().execute(sql`select public_key from media_assets where public_key is not null`)).rows;
    expect(keys).toHaveLength(1);
    await runMediaCleanup({ now: later(16 * MIN), storage: fake.storage });
    expect(await storedKeys("public")).toEqual([(keys[0] as { public_key: string }).public_key]);
  });

  it("two concurrent uploads to the same slot: one slot_taken, one media row, one object", async () => {
    const results = await Promise.all([upload(), upload()]);
    expect(results.map((r) => (r.ok ? "ok" : r.error.code)).sort()).toEqual(["ok", "slot_taken"]);
    expect(await mediaCount()).toBe(1);
    await runMediaCleanup({ now: later(16 * MIN), storage: fake.storage });
    expect(await storedKeys("private")).toHaveLength(1);
  });

  it("cleanup never deletes an object that is still referenced", async () => {
    const mediaId = await publishable();
    unwrap(await service.publishPhoto(a.ownerSession, { mediaId }, T0));
    const [publicKey] = await storedKeys("public");
    const [privateKey] = await storedKeys("private");
    await getDb().execute(sql`insert into media_object_cleanup (shop_id, bucket, object_key, reason, not_before, created_at)
      values (${a.id}, 'public', ${publicKey}, 'remove', ${T0.toISOString()}, ${T0.toISOString()}),
             (${a.id}, 'private', ${privateKey}, 'remove', ${T0.toISOString()}, ${T0.toISOString()})`);
    expect(await runMediaCleanup({ now: later(MIN), storage: fake.storage })).toMatchObject({ removed: 0, skippedReferenced: 2 });
    expect(await storedKeys("public")).toEqual([publicKey]);
    expect(await storedKeys("private")).toEqual([privateKey]);
  });

  it("without storage configured: mutations refused, nothing stored", async () => {
    const none = createMediaService({ storage: () => null });
    expectCode(await none.uploadHaircutPhoto(a.ownerSession, { haircutId: a.haircutId, kind: "after", alt: "x", bytes }, T0), "storage_unconfigured");
    expectCode(await none.uploadLogo(a.ownerSession, { bytes }, T0), "storage_unconfigured");
    expect(await runMediaCleanup({ now: T0, storage: null })).toMatchObject({ unconfigured: true });
    expect(await mediaCount()).toBe(0);
    expect(await cleanupRows()).toEqual([]);
  });
});
