import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { loadCatalog } from "@/features/haircuts/server/catalog";
import {
  createHaircut,
  deleteHaircut,
  loadPanelCatalog,
  loadPanelHaircut,
  setHaircutStatus,
  updateHaircut,
} from "@/features/haircuts/server/admin";
import type { HaircutFields } from "@/features/haircuts/panel-contracts";
import { setPasswordWithToken } from "@/server/auth/password-tokens";
import { createBarber } from "@/server/auth/staff";
import type { AuthSession } from "@/server/auth/types";
import { getDb } from "@/server/db/client";
import { tenantDb } from "@/server/db/tenant";

import { minutes, shopWithOwner, signIn, T0, testPassword, type TestShop } from "./auth-fixtures";

type Shop = TestShop & { owner: string; session: AuthSession };

async function shop(slug: string): Promise<Shop> {
  const created = await shopWithOwner(slug);
  return { ...created, session: (await signIn(created.id, created.owner, created.ownerPassword)).session };
}

async function barberOf(s: Shop): Promise<AuthSession> {
  const created = await createBarber(s.session, "barbeiro", T0);
  if (!created.ok) throw new Error(created.error.code);
  const password = testPassword();
  await setPasswordWithToken({ shopId: s.id, shopSlug: s.slug, token: created.data.token, newPassword: password, now: T0 });
  return (await signIn(s.id, "barbeiro", password)).session;
}

const fields = (over: Partial<HaircutFields> = {}): HaircutFields => ({
  name: "Degradê Navalhado (fictício)",
  description: "Laterais baixas.",
  categoryLabel: "Degradê",
  position: 5,
  ...over,
});

async function create(s: Shop, over: Partial<HaircutFields> = {}) {
  const result = await createHaircut(s.session, fields(over), minutes(1));
  if (!result.ok) throw new Error(result.error.code);
  return result.data;
}

const row = async (id: string) =>
  (await getDb().execute(sql`select slug, name, status, revision, category_label, category_slug, position from haircuts where id = ${id}`)).rows[0];
const audits = async (shopId: string) =>
  (await getDb().execute(sql`select action, target_ref, reason from audit_events where shop_id = ${shopId} and action like 'haircut.%' order by created_at, id`)).rows;
const publicSlugs = async (shopId: Shop["id"]) => {
  const result = await loadCatalog(shopId, { categoria: null });
  return result.status === "ok" ? result.haircuts.map((h) => h.slug) : null;
};

/** An uploaded photo in a slot, written directly (the media service is not under test here). */
async function attachUpload(s: Shop, haircutId: string, kind: "cover" | "before" | "after") {
  const media = (
    await getDb().execute(sql`
      insert into media_assets (shop_id, purpose, private_key, width, height, bytes, created_by, created_at, updated_at)
      values (${s.id}, 'haircut_photo', ${`shops/${s.id}/originais/${crypto.randomUUID()}.webp`}, 800, 600, 1000, ${s.session.userId}, now(), now())
      returning id`)
  ).rows[0] as { id: string };
  await getDb().execute(sql`insert into haircut_photos (shop_id, haircut_id, kind, media_id, alt) values (${s.id}, ${haircutId}, ${kind}, ${media.id}, 'Foto fictícia')`);
  return media.id;
}

describe("haircut editing from the panel (real PostgreSQL)", () => {
  let a: Shop;
  let b: Shop;

  beforeEach(async () => {
    a = await shop("a");
    b = await shop("b");
  });

  it("creates a draft with a slug from the name, invisible to the public, and audits it", async () => {
    const created = await create(a);
    expect(created.slug).toBe("degrade-navalhado-ficticio");
    expect(await row(created.id)).toMatchObject({ status: "draft", revision: 0, category_label: "Degradê", category_slug: "degrade", position: 5 });
    expect(await publicSlugs(a.id)).toEqual([]);
    expect(await audits(a.id)).toEqual([{ action: "haircut.created", target_ref: `corte:${created.id}`, reason: "criado como rascunho" }]);
    expect(await audits(b.id)).toEqual([]);
  });

  it("a repeated name gets a distinct slug; editing never changes the slug", async () => {
    const first = await create(a);
    const second = await create(a);
    expect(second.slug).not.toBe(first.slug);
    expect(second.slug.startsWith("degrade-navalhado-ficticio-")).toBe(true);
    const updated = await updateHaircut(a.session, { id: first.id, revision: 0, ...fields({ name: "Outro nome (fictício)" }) }, minutes(2));
    expect(updated).toEqual({ ok: true, data: { revision: 1 } });
    expect(await row(first.id)).toMatchObject({ slug: first.slug, name: "Outro nome (fictício)", revision: 1 });
  });

  it("a stale revision (another tab) saves nothing and reports the conflict", async () => {
    const created = await create(a);
    expect((await updateHaircut(a.session, { id: created.id, revision: 0, ...fields({ name: "Primeira (fictícia)" }) }, minutes(2))).ok).toBe(true);
    const stale = await updateHaircut(a.session, { id: created.id, revision: 0, ...fields({ name: "Antiga (fictícia)" }) }, minutes(3));
    expect(stale).toEqual({ ok: false, error: { code: "conflict", message: "O corte foi alterado em outra tela. Nada foi salvo." } });
    expect(await setHaircutStatus(a.session, { id: created.id, revision: 0, status: "published" }, minutes(3))).toMatchObject({ ok: false, error: { code: "conflict" } });
    expect(await row(created.id)).toMatchObject({ name: "Primeira (fictícia)", status: "draft", revision: 1 });
  });

  it("reuses the label the shop already shows for the same category slug (P-T06)", async () => {
    await create(a, { categoryLabel: "Degradê" });
    const second = await create(a, { name: "Outro (fictício)", categoryLabel: "degrade" });
    expect(await row(second.id)).toMatchObject({ category_label: "Degradê", category_slug: "degrade" });
    // B is not affected by A's labels.
    const inB = await create(b, { categoryLabel: "DEGRADE" });
    expect(await row(inB.id)).toMatchObject({ category_label: "DEGRADE" });
    // The only haircut of a category can still rename its own label.
    const solo = await create(a, { name: "Solo (fictício)", categoryLabel: "Navalha" });
    await updateHaircut(a.session, { id: solo.id, revision: 0, ...fields({ name: "Solo (fictício)", categoryLabel: "NAVALHA" }) }, minutes(2));
    expect(await row(solo.id)).toMatchObject({ category_label: "NAVALHA" });
  });

  it("publish shows it in the public catalog; 'retirar da publicação' hides it again", async () => {
    const created = await create(a);
    expect(await setHaircutStatus(a.session, { id: created.id, revision: 0, status: "published" }, minutes(2))).toEqual({ ok: true, data: { revision: 1 } });
    expect(await publicSlugs(a.id)).toEqual([created.slug]);
    expect(await publicSlugs(b.id)).toEqual([]);
    expect(await setHaircutStatus(a.session, { id: created.id, revision: 1, status: "draft" }, minutes(3))).toEqual({ ok: true, data: { revision: 2 } });
    expect(await publicSlugs(a.id)).toEqual([]);
    expect((await audits(a.id)).map((entry) => entry.reason)).toEqual(["criado como rascunho", "publicado", "retirado da publicação"]);
  });

  it("delete: allowed with demo slots, refused while an uploaded photo exists, refused when stale", async () => {
    const withDemo = await create(a);
    await getDb().execute(sql`insert into haircut_photos (shop_id, haircut_id, kind, asset, alt) values (${a.id}, ${withDemo.id}, 'cover', 'demo:degrade-capa', 'Ilustração')`);
    expect(await deleteHaircut(a.session, { id: withDemo.id, revision: 0 }, minutes(2))).toEqual({ ok: true, data: undefined });
    expect(await row(withDemo.id)).toBeUndefined();

    const withUpload = await create(a, { name: "Com foto (fictício)" });
    await attachUpload(a, withUpload.id, "before");
    expect(await deleteHaircut(a.session, { id: withUpload.id, revision: 0 }, minutes(2))).toMatchObject({ ok: false, error: { code: "has_uploads" } });
    expect(await deleteHaircut(a.session, { id: withUpload.id, revision: 7 }, minutes(2))).toMatchObject({ ok: false, error: { code: "conflict" } });
    expect(await row(withUpload.id)).toBeDefined();
    expect((await audits(a.id)).filter((entry) => entry.action === "haircut.deleted")).toHaveLength(1);
  });

  it("a barber can neither read the panel catalog nor write anything", async () => {
    const created = await create(a);
    const barber = await barberOf(a);
    const before = await audits(a.id);
    expect(await loadPanelCatalog(barber)).toBeNull();
    expect(await loadPanelHaircut(barber, created.id)).toBeNull();
    for (const result of [
      await createHaircut(barber, fields(), minutes(2)),
      await updateHaircut(barber, { id: created.id, revision: 0, ...fields({ name: "Barbeiro (fictício)" }) }, minutes(2)),
      await setHaircutStatus(barber, { id: created.id, revision: 0, status: "published" }, minutes(2)),
      await deleteHaircut(barber, { id: created.id, revision: 0 }, minutes(2)),
    ]) {
      expect(result).toMatchObject({ ok: false, error: { code: "forbidden" } });
    }
    expect(await row(created.id)).toMatchObject({ name: fields().name, status: "draft", revision: 0 });
    expect(await audits(a.id)).toEqual(before);
    expect(await tenantDb(a.id).haircutAdmin.listForPanel()).toHaveLength(1);
  });

  it("the owner of B cannot read or change A's haircut by its id (behaves as missing)", async () => {
    const ofA = await create(a);
    expect(await loadPanelHaircut(b.session, ofA.id)).toBeNull();
    expect(await updateHaircut(b.session, { id: ofA.id, revision: 0, ...fields({ name: "Invasor (fictício)" }) }, minutes(2))).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await setHaircutStatus(b.session, { id: ofA.id, revision: 0, status: "published" }, minutes(2))).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await deleteHaircut(b.session, { id: ofA.id, revision: 0 }, minutes(2))).toMatchObject({ ok: false, error: { code: "not_found" } });
    expect(await row(ofA.id)).toMatchObject({ name: fields().name, status: "draft", revision: 0 });
    expect(await audits(b.id)).toEqual([]);
  });

  it("the panel list has drafts and published haircuts of this shop only, with a slot summary", async () => {
    const first = await create(a, { position: 2 });
    const second = await create(a, { name: "Antes (fictício)", position: 1 });
    await create(b, { name: "De B (fictício)" });
    await getDb().execute(sql`insert into haircut_photos (shop_id, haircut_id, kind, asset, alt) values (${a.id}, ${first.id}, 'cover', 'demo:degrade-capa', 'Ilustração')`);
    await attachUpload(a, first.id, "after");
    await setHaircutStatus(a.session, { id: second.id, revision: 0, status: "published" }, minutes(2));

    const list = await loadPanelCatalog(a.session);
    expect(list?.map((item) => [item.name, item.status])).toEqual([
      ["Antes (fictício)", "published"],
      [fields().name, "draft"],
    ]);
    expect(list?.[1]?.slots).toEqual([
      { kind: "after", source: "upload", published: false, demoAsset: null },
      { kind: "cover", source: "demo", published: true, demoAsset: "demo:degrade-capa" },
    ]);
    expect(await loadPanelHaircut(a.session, "not-a-uuid")).toBeNull();
  });
});
