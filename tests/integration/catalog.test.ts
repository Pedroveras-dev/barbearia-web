import { readFileSync } from "node:fs";

import { sql } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";

import { haircutInputSchema, slugify, type HaircutInput } from "@/features/haircuts/contracts";
import { loadCatalog, loadCatalogPreview, loadHaircut, saveHaircut, type CatalogReader } from "@/features/haircuts/server/catalog";
import { getDb } from "@/server/db/client";
import { tenantDb } from "@/server/db/tenant";
import { createShop, type PlatformShop } from "@/server/platform/shops";

async function makeShop(slug: string): Promise<PlatformShop> {
  const result = await createShop({ slug, name: `Fictícia ${slug}` });
  if (!result.ok) throw new Error(result.error.message);
  return result.data;
}

const cut = (slug: string, over: Partial<HaircutInput> = {}): HaircutInput => ({
  slug,
  name: `Corte ${slug} (fictício)`,
  status: "published",
  position: 10,
  photos: [],
  ...over,
});
const photo = (kind: "cover" | "before" | "after", asset: string) => ({ kind, asset, alt: `Ilustração de demonstração (${kind})` });

async function save(shopId: PlatformShop["id"], input: HaircutInput) {
  const result = await saveHaircut(shopId, input);
  if (!result.ok) throw new Error(result.error.message);
  return result.data;
}

const all = { categoria: null, problem: null } as const;
const slugs = (result: Awaited<ReturnType<typeof loadCatalog>>) => (result.status === "ok" ? result.haircuts.map((h) => h.slug) : null);

describe("public haircut catalog (real PostgreSQL)", () => {
  let a: PlatformShop;
  let b: PlatformShop;

  beforeEach(async () => {
    a = await makeShop("a");
    b = await makeShop("b");
    await save(a.id, cut("classico", { category: "Clássicos", position: 10, photos: [photo("cover", "demo:corte-classico")] }));
    await save(a.id, cut("degrade", { category: "Degradê", position: 20 }));
    await save(a.id, cut("social", { category: "Clássicos", position: 20, name: "Social (fictício)" }));
    await save(a.id, cut("rascunho", { category: "Navalha", status: "draft", position: 0 }));
    await save(b.id, cut("barba", { category: "Barba", description: "Texto só de B (fictício)", photos: [photo("cover", "demo:barba-capa")] }));
    await save(b.id, cut("executivo", { category: "Executivo", position: 20 }));
  });

  it("A and B each see only their own published cuts and categories (A, B, A)", async () => {
    for (const [shop, expected, labels] of [
      [a, ["classico", "degrade", "social"], ["Clássicos", "Degradê"]],
      [b, ["barba", "executivo"], ["Barba", "Executivo"]],
      [a, ["classico", "degrade", "social"], ["Clássicos", "Degradê"]],
    ] as const) {
      const result = await loadCatalog(shop.id, all);
      expect(slugs(result)).toEqual(expected);
      expect(result.status === "ok" && result.categories.map((c) => c.label)).toEqual(labels);
      expect(result.status === "ok" && result.total).toBe(expected.length);
    }
    const b1 = await loadHaircut(b.id, "barba");
    expect(b1).toMatchObject({ status: "ok", haircut: { description: "Texto só de B (fictício)" } });
  });

  it("drafts never appear: list, detail, categories, preview", async () => {
    const catalog = await loadCatalog(a.id, all);
    expect(slugs(catalog)).not.toContain("rascunho");
    expect(catalog.status === "ok" && catalog.categories.map((c) => c.slug)).not.toContain("navalha");
    expect(await loadHaircut(a.id, "rascunho")).toEqual({ status: "not_found" });
    expect(await loadCatalog(a.id, { categoria: "navalha", problem: null })).toMatchObject({ status: "ok", haircuts: [], problem: "unknown" });
    const preview = await loadCatalogPreview(a.id, 10);
    expect(preview.status === "ok" && preview.haircuts.map((h) => h.slug)).toEqual(["classico", "degrade", "social"]);
    expect(preview).toMatchObject({ total: 3 });
  });

  it("filters by category and counts each category", async () => {
    const result = await loadCatalog(a.id, { categoria: "classicos", problem: null });
    expect(slugs(result)).toEqual(["classico", "social"]);
    expect(result).toMatchObject({ problem: null, total: 3, selection: { categoria: "classicos" } });
    expect(result.status === "ok" && result.categories).toEqual([
      { slug: "classicos", label: "Clássicos", count: 2 },
      { slug: "degrade", label: "Degradê", count: 1 },
    ]);
  });

  it("categories follow the shop's list order (first haircut's position), not the alphabet (Figma C2)", async () => {
    await save(a.id, cut("acabamento", { category: "Acabamento", position: 30 }));
    const result = await loadCatalog(a.id, all);
    expect(result.status === "ok" && result.categories.map((c) => c.label)).toEqual(["Clássicos", "Degradê", "Acabamento"]);
  });

  it("unknown and invalid selections return no cuts and say why", async () => {
    // Category of B, well formed: unknown in A (never leaks B's cuts).
    expect(await loadCatalog(a.id, { categoria: "barba", problem: null })).toMatchObject({ status: "ok", haircuts: [], problem: "unknown", total: 3 });
    expect(await loadCatalog(a.id, { categoria: null, problem: "invalid" })).toMatchObject({
      status: "ok",
      haircuts: [],
      problem: "invalid",
      selection: { categoria: null },
    });
    // A malformed value that bypassed the parser is never used in a query.
    const malformed = await loadCatalog(a.id, { categoria: "' OR 1=1 --", problem: null });
    expect(malformed).toMatchObject({ status: "ok", haircuts: [], problem: "invalid" });
  });

  it("orders by position, then by name", async () => {
    // degrade and social share position 20: "Corte degrade…" < "Social…".
    expect(slugs(await loadCatalog(a.id, all))).toEqual(["classico", "degrade", "social"]);
    await save(a.id, cut("social", { category: "Clássicos", position: 5, name: "Social (fictício)" }));
    expect(slugs(await loadCatalog(a.id, all))).toEqual(["social", "classico", "degrade"]);
  });

  it("detail: own slug works; B's slug through A's tenant and malformed slugs are not found", async () => {
    expect(await loadHaircut(a.id, "classico")).toMatchObject({
      status: "ok",
      haircut: { slug: "classico", category: { slug: "classicos", label: "Clássicos" }, cover: { asset: "demo:corte-classico" } },
    });
    expect(await loadHaircut(a.id, "barba")).toEqual({ status: "not_found" });
    for (const bad of ["", "../barba", "BARBA", "a".repeat(81), "barba?x=1"]) expect(await loadHaircut(a.id, bad)).toEqual({ status: "not_found" });
  });

  it("photos of another shop are never attached", async () => {
    const [ofB] = (await tenantDb(b.id).haircuts.list()).filter((h) => h.slug === "barba");
    if (!ofB) throw new Error("fixture missing");
    expect(await tenantDb(a.id).haircuts.photosOf([ofB.id])).toEqual([]);
    const [ofA] = (await tenantDb(a.id).haircuts.list()).filter((h) => h.slug === "degrade");
    if (!ofA) throw new Error("fixture missing");
    // The composite key refuses a photo of shop B pointing at A's haircut.
    await expect(
      getDb().execute(sql`insert into haircut_photos (shop_id, haircut_id, kind, asset, alt) values (${b.id}, ${ofA.id}, 'cover', 'demo:barba-capa', 'x')`),
    ).rejects.toThrow();
    expect(await loadHaircut(a.id, "degrade")).toMatchObject({ status: "ok", haircut: { cover: null } });
  });

  it("beforeAfter only with both photos; a cut without photos works", async () => {
    await save(a.id, cut("so-antes", { photos: [photo("cover", "demo:degrade-capa"), photo("before", "demo:degrade-antes")] }));
    await save(a.id, cut("par", { photos: [photo("before", "demo:degrade-antes"), photo("after", "demo:degrade-depois")] }));
    expect(await loadHaircut(a.id, "so-antes")).toMatchObject({ haircut: { cover: { asset: "demo:degrade-capa" }, beforeAfter: null } });
    expect(await loadHaircut(a.id, "par")).toMatchObject({
      haircut: { cover: null, beforeAfter: { before: { asset: "demo:degrade-antes" }, after: { asset: "demo:degrade-depois" } } },
    });
    expect(await loadHaircut(a.id, "degrade")).toEqual({
      status: "ok",
      haircut: { slug: "degrade", name: "Corte degrade (fictício)", description: null, category: { slug: "degrade", label: "Degradê" }, cover: null, beforeAfter: null },
    });
  });

  it("reading never writes (same rows, same row versions)", async () => {
    const snapshot = async () =>
      (
        await getDb().execute(
          sql`select 'h' as t, id::text, xmin::text as v, updated_at::text as u from haircuts union all select 'p', id::text, xmin::text, created_at::text from haircut_photos order by 1, 2`,
        )
      ).rows;
    const before = await snapshot();
    await loadCatalog(a.id, all);
    await loadCatalog(a.id, { categoria: "classicos", problem: null });
    await loadCatalog(b.id, { categoria: "nada", problem: null });
    await loadHaircut(a.id, "classico");
    await loadCatalogPreview(b.id);
    expect(await snapshot()).toEqual(before);
  });

  it("a failing database becomes unavailable, never an empty ok", async () => {
    const real = tenantDb(a.id).haircuts;
    const failing = (method: keyof CatalogReader): CatalogReader => ({ ...pick(real), [method]: () => Promise.reject(new Error("conexão perdida")) });
    for (const method of ["listPublished", "publishedCategories", "countPublished", "photosOf"] as const) {
      expect(await loadCatalog(a.id, all, failing(method))).toEqual({ status: "unavailable" });
      if (method !== "publishedCategories") expect(await loadCatalogPreview(a.id, 3, failing(method))).toEqual({ status: "unavailable" });
    }
    for (const method of ["findPublishedBySlug", "photosOf"] as const) {
      expect(await loadHaircut(a.id, "classico", failing(method))).toEqual({ status: "unavailable" });
    }
  });

  it("preview: default limit 3, total of published cuts", async () => {
    await save(a.id, cut("quarto", { position: 99 }));
    const preview = await loadCatalogPreview(a.id);
    expect(preview.status === "ok" && preview.haircuts.map((h) => h.slug)).toEqual(["classico", "degrade", "social"]);
    expect(preview).toMatchObject({ total: 4 });
  });
});

function pick(real: ReturnType<typeof tenantDb>["haircuts"]): CatalogReader {
  return {
    listPublished: (options) => real.listPublished(options),
    findPublishedBySlug: (slug) => real.findPublishedBySlug(slug),
    publishedCategories: () => real.publishedCategories(),
    countPublished: () => real.countPublished(),
    photosOf: (ids) => real.photosOf(ids),
  };
}

describe("haircut write for the seed (real PostgreSQL)", () => {
  it("rejects invalid input without writing anything", async () => {
    const a = await makeShop("a");
    const invalid: unknown[] = [
      { ...cut("x"), shopId: "forjado" },
      { ...cut("x"), status: "publicado" },
      { ...cut("x"), photos: [photo("cover", "https://evil.example/x.png")] },
      { ...cut("x"), photos: [photo("cover", "demo:a"), photo("cover", "demo:b")] },
      { ...cut("x"), category: "!!!" },
      { ...cut("X Y") },
      { ...cut("x"), position: -1 },
    ];
    for (const input of invalid) expect(await saveHaircut(a.id, input)).toMatchObject({ ok: false, error: { code: "invalid_input" } });
    expect(await tenantDb(a.id).haircuts.list()).toEqual([]);
  });

  it("updates by slug and replaces the photos atomically", async () => {
    const a = await makeShop("a");
    const first = await save(a.id, cut("par", { photos: [photo("before", "demo:degrade-antes"), photo("after", "demo:degrade-depois")] }));
    expect(first.created).toBe(true);
    const second = await save(a.id, cut("par", { name: "Par renomeado (fictício)", photos: [photo("cover", "demo:degrade-capa")] }));
    expect(second).toEqual({ id: first.id, created: false });
    expect((await tenantDb(a.id).haircuts.photosOf([first.id])).map((p) => p.kind)).toEqual(["cover"]);

    // A photo the database refuses rolls back the whole write: fields and old photos stay.
    const write = tenantDb(a.id).haircuts.saveBySlug({
      slug: "par",
      name: "Nunca gravado",
      description: null,
      category: null,
      status: "draft",
      position: 0,
      photos: [{ kind: "after", asset: "https://evil.example/x.png", alt: "x" }],
    });
    await expect(write).rejects.toThrow();
    expect(await loadHaircut(a.id, "par")).toMatchObject({ status: "ok", haircut: { name: "Par renomeado (fictício)", cover: { asset: "demo:degrade-capa" } } });
  });

  it("the same slug in two shops is two independent cuts", async () => {
    const a = await makeShop("a");
    const b = await makeShop("b");
    await save(a.id, cut("igual", { name: "De A (fictício)" }));
    await save(b.id, cut("igual", { name: "De B (fictício)" }));
    expect(await loadHaircut(a.id, "igual")).toMatchObject({ haircut: { name: "De A (fictício)" } });
    expect(await loadHaircut(b.id, "igual")).toMatchObject({ haircut: { name: "De B (fictício)" } });
  });

  it("create({ name }) still works: slug from the name, suffix on collision, own shop only", async () => {
    const a = await makeShop("a");
    const b = await makeShop("b");
    const first = await tenantDb(a.id).haircuts.create({ name: "Barba & Bigode (exemplo)" });
    const second = await tenantDb(a.id).haircuts.create({ name: "Barba & Bigode (exemplo)" });
    const inB = await tenantDb(b.id).haircuts.create({ name: "Barba & Bigode (exemplo)" });
    const symbols = await tenantDb(a.id).haircuts.create({ name: "!!!" });
    expect(first.slug).toBe(slugify("Barba & Bigode (exemplo)"));
    expect(second.slug).toMatch(new RegExp(`^${first.slug}-[a-z0-9]{6}$`));
    expect(inB.slug).toBe(first.slug);
    expect(symbols.slug).toBe("corte");
    expect([first, second, symbols].every((h) => h.status === "draft")).toBe(true);
    expect((await tenantDb(a.id).haircuts.create({ name: "Outro", slug: "meu-slug" })).slug).toBe("meu-slug");
  });
});

describe("demo catalog files", () => {
  const load = (slug: string): unknown[] => JSON.parse(readFileSync(`scripts/catalog/${slug}.json`, "utf8"));

  it("are valid write inputs with the agreed shape", () => {
    const parse = (slug: string) => load(slug).map((item) => haircutInputSchema.parse(item));
    const a = parse("barbearia-a");
    const b = parse("barbearia-b");
    const c = parse("barbearia-c");
    const published = (list: HaircutInput[]) => list.filter((h) => h.status === "published");
    const categories = (list: HaircutInput[]) => new Set(published(list).map((h) => h.category));
    expect(published(a)).toHaveLength(3);
    expect(a.filter((h) => h.status === "draft")).toHaveLength(1);
    expect(categories(a).size).toBe(2);
    expect(published(b)).toHaveLength(2);
    expect([...categories(b)].some((cat) => categories(a).has(cat))).toBe(false);
    expect(published(c)).toHaveLength(3);
    expect(c.map((h) => h.photos.map((p) => p.kind).sort().join(","))).toEqual(["after,before,cover", "cover", ""]);
    const assets = new Set(["demo:corte-classico", "demo:degrade-capa", "demo:degrade-antes", "demo:degrade-depois", "demo:barba-capa", "demo:social-capa"]);
    for (const h of [...a, ...b, ...c]) {
      expect(h.name).toMatch(/fictíci|demonstraç/i);
      for (const p of h.photos) {
        expect(assets.has(p.asset)).toBe(true);
        expect(p.alt).toMatch(/demonstração/i);
      }
    }
  });
});
