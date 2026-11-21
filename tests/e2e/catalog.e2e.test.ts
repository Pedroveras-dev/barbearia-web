import { Pool } from "pg";
import { afterAll, describe, expect, it } from "vitest";

import { resolveTestDatabaseUrl } from "../integration/test-database";
import { get, type HttpResult } from "./http";

// Catalogs inserted by global-setup.ts (insertCatalogs).
const A = "a.barbearia.test";
const B = "b.barbearia.test";
const A_CUTS = ["Degradê Navalhado A", "Clássico na Tesoura A", "Máquina Baixa A"];
const B_CUTS = ["Barba Completa B", "Social Executivo B"];
const DRAFT = ["Rascunho Secreto A", "rascunho-secreto", "Experimental", "Ilustração do rascunho secreto"];
const pool = new Pool({ connectionString: resolveTestDatabaseUrl(), max: 1 });

afterAll(async () => {
  await pool.end();
});

/** The rendered <main> (the list, filters and states), without the streaming payload around it. */
const mainOf = (res: HttpResult) => /<main[\s\S]*?<\/main>/.exec(res.body)?.[0] ?? "";
const expectPrivate = (res: HttpResult) => {
  expect(res.headers["cache-control"]).toMatch(/private/);
  expect(res.headers["cache-control"]).toMatch(/no-store/);
};
const expectNone = (body: string, values: readonly string[]) => {
  for (const value of values) expect(body, value).not.toContain(value);
};
const clearFilters = /<a[^>]*href="\/cortes"[^>]*>Limpar filtros<\/a>/;

describe("public haircut catalog over HTTP (production build)", () => {
  it("/cortes on each host lists only that shop's published haircuts, alternating A/B/A", async () => {
    for (const [host, own, other] of [[A, A_CUTS, B_CUTS], [B, B_CUTS, A_CUTS], [A, A_CUTS, B_CUTS]] as const) {
      const res = await get("/cortes", { host });
      expect(res.status, host).toBe(200);
      expectPrivate(res);
      for (const name of own) expect(res.body).toContain(name);
      expectNone(res.body, other);
      expectNone(res.body, DRAFT);
    }
    const a = await get("/cortes", { host: A });
    expect(a.body).toContain("3 cortes encontrados.");
    expect(a.body).toContain('href="/cortes/degrade-navalhado"');
    expect(a.body).toMatch(/<a[^>]*aria-current="page"[^>]*>Todos/);
    expect(a.body).not.toMatch(clearFilters);
  });

  it("filters come from the published categories of the shop only", async () => {
    const a = mainOf(await get("/cortes", { host: A }));
    expect(a).toContain('href="/cortes?categoria=degrade"');
    expect(a).toContain('href="/cortes?categoria=classico"');
    expect(a).not.toContain("categoria=experimental");
    expect(a).not.toContain("categoria=barba");
    const b = mainOf(await get("/cortes", { host: B }));
    expect(b).toContain('href="/cortes?categoria=barba"');
    expect(b).not.toContain("categoria=degrade");
  });

  it("?categoria= rebuilds the same selection for the same URL, for any visitor", async () => {
    const first = await get("/cortes?categoria=degrade", { host: A });
    const again = await get("/cortes?categoria=degrade", { host: A, cookie: "outro=visitante", "user-agent": "outro-navegador" });
    expect(first.status).toBe(200);
    expectPrivate(first);
    expect(mainOf(first)).not.toBe("");
    expect(mainOf(again)).toBe(mainOf(first));
    expect(first.body).toContain("Degradê Navalhado A");
    expectNone(mainOf(first), ["Clássico na Tesoura A", "Máquina Baixa A"]);
    expect(first.body).toContain("1 corte encontrado em Degradê.");
    expect(first.body).toMatch(/<a[^>]*aria-current="page"[^>]*>Degradê/);
    expect(first.body).toMatch(clearFilters);
  });

  it("an empty categoria means no filter", async () => {
    const res = await get("/cortes?categoria=", { host: A });
    expect(mainOf(res)).toBe(mainOf(await get("/cortes", { host: A })));
    expect(res.body).not.toMatch(clearFilters);
  });

  it("a well-formed unknown category (including a draft-only one) shows zero results and Limpar filtros", async () => {
    for (const categoria of ["inexistente", "experimental", "barba"]) {
      const res = await get(`/cortes?categoria=${categoria}`, { host: A });
      expect(res.status, categoria).toBe(200);
      expect(res.body).toContain("Nenhum corte nesta categoria.");
      expect(res.body).toMatch(clearFilters);
      expectNone(mainOf(res), [...A_CUTS, ...B_CUTS, ...DRAFT]);
    }
  });

  it("a malformed category is reported as invalid, never echoed, with Limpar filtros", async () => {
    for (const raw of ["%3Cscript%3Ealert(1)%3C%2Fscript%3E", "a%20b", "..%2Fx", "x".repeat(65)]) {
      const res = await get(`/cortes?categoria=${raw}`, { host: A });
      expect(res.status, raw).toBe(200);
      expect(res.body).toContain("O filtro deste link não é válido.");
      expect(res.body).toMatch(clearFilters);
      expect(res.body).not.toContain("<script>alert(1)");
      expect(mainOf(res)).not.toMatch(/aria-current="page"/);
    }
  });

  it("a shopId sent by the browser is ignored", async () => {
    const idB = (await pool.query<{ id: string }>("SELECT id FROM shops WHERE slug = 'b'")).rows[0]?.id ?? "";
    const res = await get(`/cortes?shopId=${idB}`, { host: A, "x-shop-id": idB, "x-tenant": "b" });
    for (const name of A_CUTS) expect(res.body).toContain(name);
    expectNone(res.body, B_CUTS);
  });

  it("detail of A's haircut on A: name, photos labelled as demonstration, before/after", async () => {
    const res = await get("/cortes/degrade-navalhado", { host: A });
    expect(res.status).toBe(200);
    expectPrivate(res);
    expect(res.body).toContain("Degradê Navalhado A");
    expect(res.body).toContain("Imagem de demonstração");
    expect(res.body).toContain('alt="Ilustração de um degradê com laterais baixas"');
    expect(res.body).toMatch(/src="\/_next\/static\/media\/[^"]+\.svg"/);
    expect(res.body).toContain("Ver antes e depois");
    expect(res.body).toContain('href="/cortes?categoria=degrade"');
    expect(res.body).toContain("<title>Degradê Navalhado A — Barbearia A (fictícia)</title>");
  });

  it("detail without photos shows no image and no before/after button", async () => {
    const res = await get("/cortes/classico-tesoura", { host: A });
    expect(res.status).toBe(200);
    expect(res.body).toContain("Clássico na Tesoura A");
    expectNone(mainOf(res), ["Imagem de demonstração", "Ver antes e depois", "<img"]);
  });

  it("a B slug on A's host shows no B data (not found state)", async () => {
    const res = await get("/cortes/barba-completa", { host: A });
    expect(res.status).toBe(200); // the state renders inside the stream (see DECISOES/T09)
    expectPrivate(res);
    expect(res.body).toContain("Corte não encontrado");
    expect(res.body).toContain('href="/cortes"');
    expectNone(res.body, [...B_CUTS, "toalha quente", "Ilustração de uma barba completa"]);
    expect((await get("/cortes/barba-completa", { host: B })).body).toContain("Barba Completa B");
  });

  it("the draft never appears: list, filters, detail and home", async () => {
    for (const path of ["/cortes", "/", "/cortes?categoria=degrade"]) expectNone((await get(path, { host: A })).body, DRAFT);
    // These URLs carry the draft's slug or category themselves, so only the rendered content is checked.
    const byCategory = await get("/cortes?categoria=experimental", { host: A });
    expect(byCategory.body).toContain("Nenhum corte nesta categoria.");
    expectNone(mainOf(byCategory), ["Rascunho Secreto A", "Ilustração do rascunho secreto", 'aria-current="page"']);
    const detail = await get("/cortes/rascunho-secreto", { host: A });
    expect(detail.body).toContain("Corte não encontrado");
    expectNone(detail.body, ["Rascunho Secreto A", "Não publicado.", "Ilustração do rascunho secreto"]);
  });

  it("malformed slugs are not found", async () => {
    for (const slug of ["Degrade-Navalhado", "degrade--navalhado", "%3Cscript%3E", "x".repeat(81)]) {
      const res = await get(`/cortes/${slug}`, { host: A });
      expect([200, 404], slug).toContain(res.status);
      expect(res.body, slug).not.toContain("Degradê Navalhado A</h1>");
    }
  });

  it("the internal route cannot be reached directly", async () => {
    for (const [host, path] of [
      [A, `/${A}/cortes`],
      [A, `/${B}/cortes`],
      [B, `/${A}/cortes/degrade-navalhado`],
      ["barbearia.test", `/${A}/cortes`],
    ] as const) {
      expect((await get(path, { host })).status, `${host} ${path}`).toBe(404);
    }
  });

  it("the home shows the vitrine section with a link to /cortes and no 'em preparação' for the vitrine", async () => {
    const a = await get("/", { host: A });
    expect(a.body).toContain('id="cortes"');
    expect(a.body).toMatch(/<a[^>]*href="\/cortes"[^>]*>Ver todos os/);
    expect(a.body).toContain("Degradê Navalhado A");
    expect(a.body).not.toContain("A vitrine de cortes ainda está em preparação");
    expectNone(a.body, B_CUTS);
    const b = await get("/", { host: B });
    expect(b.body).toContain("Barba Completa B");
    expectNone(b.body, A_CUTS);
  });
});
