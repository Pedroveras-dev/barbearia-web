import { createHmac } from "node:crypto";

import { Pool } from "pg";
import sharp from "sharp";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";

import { resolveTestDatabaseUrl } from "../integration/test-database";
import { sessionCookieFrom, submitForm } from "./forms";
import { get } from "./http";
import { getBytes, postPanelForm } from "./panel-forms";

const A = "a.barbearia.test";
const B = "b.barbearia.test";
const passwords = inject("passwords");
const pool = new Pool({ connectionString: resolveTestDatabaseUrl(), max: 1 });
const CONFLICT = "O corte foi alterado em outra tela. Nada foi salvo.";
const has = (value: string) => (form: string) => form.includes(value);

let ownerA = "";
let ownerB = "";
let barberA = "";

async function cookieFor(host: string, usuario: string, senha: string): Promise<string> {
  const cookie = sessionCookieFrom(await submitForm({ host, page: "/entrar", fields: { usuario, senha } }));
  if (!cookie) throw new Error("login failed");
  return cookie;
}

beforeAll(async () => {
  ownerA = await cookieFor(A, "dono", passwords.ownerA);
  ownerB = await cookieFor(B, "dono", passwords.ownerB);
  barberA = await cookieFor(A, "barbeiro", passwords.barberA);
});

const SEEDED = ["degrade-navalhado", "classico-tesoura", "maquina-baixa", "rascunho-secreto", "barba-completa", "social-executivo"];

afterAll(async () => {
  // Leave the catalogs as the other test files expect them (global-setup seed).
  await pool.query("DELETE FROM haircuts WHERE NOT (slug = ANY($1))", [SEEDED]);
  await pool.end();
});

const haircut = async (name: string) =>
  (await pool.query("SELECT h.id, h.slug, h.status, h.revision, h.name, s.slug AS shop FROM haircuts h JOIN shops s ON s.id = h.shop_id WHERE h.name = $1", [name])).rows[0] as
    | { id: string; slug: string; status: string; revision: number; name: string; shop: string }
    | undefined;
const countHaircuts = async () => Number((await pool.query("SELECT count(*) AS n FROM haircuts")).rows[0].n);

async function createDraft(name: string): Promise<{ id: string; slug: string }> {
  const res = await postPanelForm({ host: A, page: "/painel/cortes/novo", cookie: ownerA, match: has('name="nome"'), fields: { nome: name, descricao: "Fictício.", categoria: "Teste", posicao: "50" } });
  expect(res.status).toBe(303);
  const row = await haircut(name);
  if (!row) throw new Error("not created");
  expect(res.headers.location).toBe(`/painel/cortes/${row.id}?aviso=criado`);
  return row;
}

describe("showcase editing from the panel over HTTP (production build)", () => {
  it("the owner creates a draft: the public catalog does not show it", async () => {
    const created = await createDraft("Rascunho do Painel A");
    expect(await haircut("Rascunho do Painel A")).toMatchObject({ status: "draft", revision: 0, shop: "a", slug: "rascunho-do-painel-a" });
    const editor = await get(`/painel/cortes/${created.id}?aviso=criado`, { host: A, cookie: ownerA });
    expect(editor.status).toBe(200);
    expect(editor.body).toContain("Rascunho criado.");
    expect(editor.body).not.toContain("shops/"); // no object key in the panel
    expect((await get("/cortes", { host: A })).body).not.toContain("Rascunho do Painel A");
    expect((await get(`/cortes/${created.slug}`, { host: A })).status).toBe(404); // draft: real 404 (P-T05, T11)
  });

  it("edit saves with the revision; a stale form saves nothing", async () => {
    const created = await createDraft("Editável A");
    const page = `/painel/cortes/${created.id}`;
    const edit = (nome: string, override?: Record<string, string>) =>
      postPanelForm({ host: A, page, cookie: ownerA, match: has('name="nome"'), fields: { nome, descricao: "", categoria: "", posicao: "7" }, override });
    expect((await edit("Editável A (renomeado)")).body).toContain("Alterações salvas.");
    expect(await haircut("Editável A (renomeado)")).toMatchObject({ revision: 1, slug: created.slug });
    const stale = await edit("Nome antigo A", { revisao: "0" });
    expect(stale.body).toContain(CONFLICT);
    expect(await haircut("Nome antigo A")).toBeUndefined();
  });

  it("publish shows it on A only; 'Retirar da publicação' hides it again", async () => {
    const created = await createDraft("Publicável A");
    const page = `/painel/cortes/${created.id}`;
    const toggle = () => postPanelForm({ host: A, page, cookie: ownerA, match: has('name="situacao"') });
    expect((await toggle()).body).toContain("Corte publicado no site.");
    expect((await get("/cortes", { host: A })).body).toContain("Publicável A");
    expect((await get("/cortes", { host: B })).body).not.toContain("Publicável A");
    expect((await toggle()).body).toContain("Corte retirado da publicação.");
    expect((await get("/cortes", { host: A })).body).not.toContain("Publicável A");
  });

  it("delete removes the haircut and goes back to the list", async () => {
    const created = await createDraft("Excluível A");
    const res = await postPanelForm({ host: A, page: `/painel/cortes/${created.id}`, cookie: ownerA, match: has("Excluir definitivamente") });
    expect(res.status).toBe(303);
    expect(res.headers.location).toBe("/painel/cortes?aviso=excluido");
    expect(await haircut("Excluível A")).toBeUndefined();
  });

  it("a barber sees a notice and no form; posting the owner's form changes nothing", async () => {
    const list = await get("/painel/cortes", { host: A, cookie: barberA });
    expect(list.body).toContain("Somente o dono da barbearia gerencia");
    expect(list.body).not.toContain("Novo corte");
    const created = await createDraft("Do Dono A");
    const ownerHtml = (await get(`/painel/cortes/${created.id}`, { host: A, cookie: ownerA })).body;
    const before = await countHaircuts();
    const novoHtml = (await get("/painel/cortes/novo", { host: A, cookie: ownerA })).body;
    const create = await postPanelForm({ host: A, page: "/painel/cortes/novo", cookie: barberA, formHtml: novoHtml, match: has('name="nome"'), fields: { nome: "Do Barbeiro A" } });
    expect(create.status).not.toBe(303);
    const publish = await postPanelForm({ host: A, page: `/painel/cortes/${created.id}`, cookie: barberA, formHtml: ownerHtml, match: has('name="situacao"') });
    expect(publish.body).toContain("Somente o dono da barbearia pode gerenciar a vitrine.");
    expect(await countHaircuts()).toBe(before);
    expect(await haircut("Do Dono A")).toMatchObject({ status: "draft", revision: 0 });
  });

  it("the owner of B posting A's haircut id on B changes nothing (missing for B)", async () => {
    const created = await createDraft("Alvo de B");
    const ownerHtml = (await get(`/painel/cortes/${created.id}`, { host: A, cookie: ownerA })).body;
    const res = await postPanelForm({ host: B, page: `/painel/cortes/${created.id}`, cookie: ownerB, formHtml: ownerHtml, match: has('name="situacao"') });
    expect(res.body).not.toContain("Corte publicado no site.");
    expect(await haircut("Alvo de B")).toMatchObject({ status: "draft", revision: 0 });
    expect((await get(`/painel/cortes/${created.id}`, { host: B, cookie: ownerB })).body).toContain("Corte não encontrado");
  });

  it("a forged shop field is refused as a whole (nothing is created)", async () => {
    const idB = (await pool.query("SELECT id FROM shops WHERE slug = 'b'")).rows[0].id as string;
    const before = await countHaircuts();
    const res = await postPanelForm({ host: A, page: "/painel/cortes/novo", cookie: ownerA, match: has('name="nome"'), fields: { nome: "Forjado", shopId: idB } });
    expect(res.status).not.toBe(303);
    expect(res.body).toContain("Recarregue a página e tente de novo.");
    expect(await countHaircuts()).toBe(before);
  });

  it.each([
    ["another origin", "https://evil.example"],
    ["no Origin header", null],
  ] as const)("%s: nothing is written", async (_label, origin) => {
    const before = await countHaircuts();
    const res = await postPanelForm({ host: A, page: "/painel/cortes/novo", cookie: ownerA, match: has('name="nome"'), fields: { nome: "Cruzado" }, origin }).catch(() => ({ status: 0, headers: {}, body: "" }));
    expect(res.status).not.toBe(303);
    expect(await countHaircuts()).toBe(before);
  });
});

// Photo flow: needs the real media service (local storage started by the global setup).
const png = () => sharp({ create: { width: 800, height: 600, channels: 3, background: { r: 30, g: 90, b: 160 } } }).png().toBuffer();
const mediaUrls = (html: string) => [...html.matchAll(/\/midia\/shops\/[a-z0-9/-]+\.webp/g)].map((match) => match[0]);

const shopIdOf = async (slug: string) => (await pool.query("SELECT id FROM shops WHERE slug = $1", [slug])).rows[0].id as string;

/** The private master route opens only with a valid, unexpired signature for this host's shop. */
async function expectPrivateRouteGuards(signed: string, mediaId: string) {
  expect((await getBytes(signed, { host: B })).status).toBe(404); // A's link on B's host
  const tampered = signed.replace(/sig=([0-9a-f]+)/, (_all, sig: string) => `sig=${sig.slice(0, -1)}${sig.endsWith("0") ? "1" : "0"}`);
  expect((await getBytes(tampered, { host: A })).status).toBe(404);
  expect((await getBytes(`/api/painel/midia/${mediaId}`, { host: A })).status).toBe(404); // no exp/sig
  expect((await getBytes(signed.replace(/[?&]sig=[0-9a-f]+/, ""), { host: A })).status).toBe(404); // exp only

  const shopA = await shopIdOf("a");
  const key = `shops/${shopA}/originais/${mediaId}.webp`;
  const craft = (exp: number) => `/api/painel/midia/${mediaId}?exp=${exp}&sig=${createHmac("sha256", inject("mediaSecret")).update(`${shopA}|${key}|${exp}`).digest("hex")}`;
  const now = Math.floor(Date.now() / 1000);
  expect((await getBytes(craft(now + 120), { host: A })).status).toBe(200); // the crafted link is well formed…
  expect((await getBytes(craft(now - 60), { host: A })).status).toBe(404); // …so only the expiry refuses this one
}

describe("authorized photos over HTTP: only consented and published photos are public", () => {
  it("upload → consent → publish → revoke, with A/B isolation on the panel and the media URLs", async () => {
    const created = await createDraft("Com Foto A");
    const page = `/painel/cortes/${created.id}`;
    const slot = (operation: string) => (form: string) => form.includes(`value="${operation}"`) && form.includes('name="operacao"');
    await postPanelForm({ host: A, page, cookie: ownerA, match: has('name="situacao"') }); // publish the haircut
    const detail = () => get(`/cortes/${created.slug}`, { host: A });
    const beforeUpload = (await get(page, { host: A, cookie: ownerA })).body; // still has the delete form

    const upload = await postPanelForm({
      host: A, page, cookie: ownerA, match: (form) => slot("enviar")(form) && form.includes('value="capa"'),
      fields: { alt: "Corte fictício visto de lado" }, file: { field: "arquivo", name: "foto.png", type: "image/png", bytes: await png() },
    });
    expect(upload.body).toContain("Foto enviada.");
    expect(mediaUrls((await detail()).body)).toEqual([]);

    const personal = await postPanelForm({ host: A, page, cookie: ownerA, match: slot("autorizar"), fields: { referencia: "cliente 85999998888", confirmacao: "sim" } });
    expect(personal.body).toContain("Não escreva telefone, e-mail nem documento do cliente");
    expect(Number((await pool.query("SELECT count(*) AS n FROM photo_consents")).rows[0].n)).toBe(0);
    const consent = await postPanelForm({ host: A, page, cookie: ownerA, match: slot("autorizar"), fields: { referencia: "termo em papel nº 1", confirmacao: "sim" } });
    expect(consent.body).toContain("Autorização registrada.");
    expect(mediaUrls((await detail()).body)).toEqual([]);
    const mediaId = (await pool.query("SELECT media_id FROM haircut_photos WHERE haircut_id = $1 AND kind = 'cover'", [created.id])).rows[0].media_id as string;

    // B's owner cannot act on A's photo, and A's signed preview does not open on B.
    const ownerHtml = (await get(page, { host: A, cookie: ownerA })).body;
    const crossed = await postPanelForm({ host: B, page, cookie: ownerB, formHtml: ownerHtml, match: slot("publicar") });
    expect(crossed.body).not.toContain("Foto publicada na vitrine.");
    const signed = /\/api\/painel\/midia\/[^"]+/.exec(ownerHtml)?.[0]?.replace(/&amp;/g, "&");
    expect(signed).toBeDefined(); // preview of the private original, issued after the consent
    expect(await getBytes(signed ?? "", { host: A })).toMatchObject({ status: 200, type: "image/webp" });
    await expectPrivateRouteGuards(signed ?? "", mediaId);

    expect((await postPanelForm({ host: A, page, cookie: ownerA, match: slot("publicar") })).body).toContain("Foto publicada na vitrine.");
    const [url] = mediaUrls((await detail()).body);
    expect(url).toBeDefined();
    expect(await getBytes(url ?? "", { host: A })).toMatchObject({ status: 200, type: "image/webp" });
    expect((await getBytes(url ?? "", { host: B })).status).toBe(404); // A's public URL on B's host
    expect((await getBytes(`/midia/shops/${await shopIdOf("a")}/originais/${mediaId}.webp`, { host: A })).status).toBe(404); // the private master is never public
    expect((await get(page, { host: A, cookie: ownerA })).body).toContain("termo em papel nº 1");

    const revoke = await postPanelForm({ host: A, page, cookie: ownerA, match: slot("revogar"), fields: { motivo: "Cliente pediu (fictício)" } });
    expect(revoke.body).toContain("Autorização revogada.");
    expect(mediaUrls((await detail()).body)).toEqual([]);
    expect((await getBytes(url ?? "", { host: A })).status).toBe(404);

    // The haircut cannot be deleted while the photo exists; after deleting the photo it can.
    const revision = String((await haircut("Com Foto A"))?.revision);
    const refused = await postPanelForm({ host: A, page, cookie: ownerA, match: has("Excluir definitivamente"), formHtml: beforeUpload, override: { revisao: revision } });
    expect(refused.body).toContain("Este corte tem fotos enviadas.");
    expect((await postPanelForm({ host: A, page, cookie: ownerA, match: slot("excluir") })).body).toContain("Foto excluída.");
    expect((await pool.query("SELECT state FROM media_assets WHERE id = $1", [mediaId])).rows[0].state).toBe("deleted");
  });

  // Public pages pass no shopId to ShopHeader yet (integrator's files), so the header is checked on the panel.
  it("logo: upload shows it in A's header only; removing it brings back the monogram", async () => {
    const upload = await postPanelForm({ host: A, page: "/painel/barbearia", cookie: ownerA, match: has("Enviar logo"), file: { field: "arquivo", name: "logo.png", type: "image/png", bytes: await png() } });
    expect(upload.body).toContain("Logo atualizada.");
    const [logo] = mediaUrls((await get("/painel", { host: A, cookie: ownerA })).body);
    expect(logo).toBeDefined();
    expect(await getBytes(logo ?? "", { host: A })).toMatchObject({ status: 200, type: "image/webp" });
    expect((await getBytes(logo ?? "", { host: B })).status).toBe(404);
    expect(mediaUrls((await get("/painel", { host: B, cookie: ownerB })).body)).toEqual([]);
    expect((await postPanelForm({ host: A, page: "/painel/barbearia", cookie: ownerA, match: has("Remover logo") })).body).toContain("Logo removida.");
    expect(mediaUrls((await get("/painel", { host: A, cookie: ownerA })).body)).toEqual([]);
  });
});
