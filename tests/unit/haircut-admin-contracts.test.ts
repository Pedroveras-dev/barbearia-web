import { describe, expect, it } from "vitest";

import {
  checkUploadFile,
  formFields,
  parseHaircutCreate,
  parseHaircutDelete,
  parseHaircutStatus,
  parseHaircutUpdate,
  parsePhotoConsent,
  parsePhotoRevoke,
  parsePhotoTarget,
  parsePhotoUpload,
  parseLogoUpload,
} from "@/features/haircuts/panel-contracts";

const ID = "3f2b8c1e-5d4a-4b6f-9a7e-1c2d3e4f5a6b";
const OTHER = "00000000-0000-4000-8000-000000000000";

describe("formFields — FormData to plain text fields", () => {
  it("drops React's $ACTION_ fields and keeps the visible ones", () => {
    const data = new FormData();
    data.append("$ACTION_REF_1", "");
    data.append("$ACTION_1:0", '{"id":"x"}');
    data.append("$ACTION_KEY", "k0");
    data.append("nome", "Degradê");
    expect(formFields(data)).toEqual({ nome: "Degradê" });
  });

  it("refuses a file where text is expected and repeated fields", () => {
    const withFile = new FormData();
    withFile.append("nome", new File(["x"], "x.txt"));
    expect(formFields(withFile)).toBeNull();
    const repeated = new FormData();
    repeated.append("nome", "a");
    repeated.append("nome", "b");
    expect(formFields(repeated)).toBeNull();
  });

  it("leaves the named file field out of the text fields", () => {
    const data = new FormData();
    data.append("arquivo", new File([new Uint8Array([1, 2])], "foto.jpg", { type: "image/jpeg" }));
    data.append("alt", "Degradê visto de lado");
    expect(formFields(data, "arquivo")).toEqual({ alt: "Degradê visto de lado" });
  });
});

describe("parseHaircutCreate — new haircut (always a draft)", () => {
  const valid = { nome: "  Degradê navalhado ", descricao: " Laterais baixas. ", categoria: " Degradê ", posicao: "10" };

  it("trims and converts the fields", () => {
    expect(parseHaircutCreate(valid)).toEqual({
      ok: true,
      value: { name: "Degradê navalhado", description: "Laterais baixas.", categoryLabel: "Degradê", position: 10 },
    });
  });

  it("empty description and category become null; empty position is 0", () => {
    expect(parseHaircutCreate({ nome: "Social", descricao: "  ", categoria: "", posicao: "" })).toEqual({
      ok: true,
      value: { name: "Social", description: null, categoryLabel: null, position: 0 },
    });
  });

  it.each([
    ["nome", { ...valid, nome: "   " }],
    ["nome", { ...valid, nome: "x".repeat(81) }],
    ["descricao", { ...valid, descricao: "x".repeat(501) }],
    ["categoria", { ...valid, categoria: "x".repeat(41) }],
    ["categoria", { ...valid, categoria: "&&& !!" }],
    ["posicao", { ...valid, posicao: "10000" }],
    ["posicao", { ...valid, posicao: "-1" }],
    ["posicao", { ...valid, posicao: "1.5" }],
    ["posicao", { ...valid, posicao: "dez" }],
  ])("reports the invalid field %s", (field, raw) => {
    const result = parseHaircutCreate(raw);
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.kind).toBe("invalid");
    expect(result.kind === "invalid" ? Object.keys(result.fields) : []).toEqual([field]);
  });

  it("accepts the limits", () => {
    const result = parseHaircutCreate({ nome: "x".repeat(80), descricao: "y".repeat(500), categoria: "z".repeat(40), posicao: "9999" });
    expect(result.ok).toBe(true);
  });

  it("unknown keys (a forged shop, role, slug, status) are a bad request, not ignored", () => {
    for (const forged of [{ shopId: OTHER }, { papel: "owner" }, { slug: "outro" }, { situacao: "publicado" }, { revisao: "0" }]) {
      expect(parseHaircutCreate({ ...valid, ...forged })).toEqual({ ok: false, kind: "bad_request" });
    }
  });

  it("missing required fields or non-text values are a bad request", () => {
    expect(parseHaircutCreate({ descricao: "", categoria: "", posicao: "0" })).toEqual({ ok: false, kind: "bad_request" });
    expect(parseHaircutCreate({ ...valid, nome: 5 })).toEqual({ ok: false, kind: "bad_request" });
  });
});

describe("parseHaircutUpdate — edit with the revision the person saw", () => {
  const valid = { corte: ID, revisao: "3", nome: "Social", descricao: "", categoria: "Clássico", posicao: "2" };

  it("returns id, revision and values", () => {
    expect(parseHaircutUpdate(valid)).toEqual({
      ok: true,
      value: { id: ID, revision: 3, name: "Social", description: null, categoryLabel: "Clássico", position: 2 },
    });
  });

  it.each([
    { ...valid, corte: "not-a-uuid" },
    { ...valid, revisao: "-1" },
    { ...valid, revisao: "abc" },
    { ...valid, revisao: "1234567890" },
    { ...valid, shopId: OTHER },
    { ...valid, slug: "novo-endereco" },
  ])("bad request: %o", (raw) => {
    expect(parseHaircutUpdate(raw)).toEqual({ ok: false, kind: "bad_request" });
  });
});

describe("parseHaircutStatus and parseHaircutDelete", () => {
  it("publicado / rascunho map to the stored states", () => {
    expect(parseHaircutStatus({ corte: ID, revisao: "1", situacao: "publicado" })).toEqual({ ok: true, value: { id: ID, revision: 1, status: "published" } });
    expect(parseHaircutStatus({ corte: ID, revisao: "2", situacao: "rascunho" })).toEqual({ ok: true, value: { id: ID, revision: 2, status: "draft" } });
  });

  it("anything else is a bad request", () => {
    expect(parseHaircutStatus({ corte: ID, revisao: "1", situacao: "published" })).toEqual({ ok: false, kind: "bad_request" });
    expect(parseHaircutStatus({ corte: ID, revisao: "1", situacao: "publicado", shopId: OTHER })).toEqual({ ok: false, kind: "bad_request" });
  });

  it("delete needs the id and the revision", () => {
    expect(parseHaircutDelete({ corte: ID, revisao: "4" })).toEqual({ ok: true, value: { id: ID, revision: 4 } });
    expect(parseHaircutDelete({ corte: ID })).toEqual({ ok: false, kind: "bad_request" });
  });
});

describe("photo forms", () => {
  it("upload: kind in pt-BR, alt text required (1–200)", () => {
    expect(parsePhotoUpload({ corte: ID, tipo: "capa", alt: " Degradê de lado " })).toEqual({ ok: true, value: { haircutId: ID, kind: "cover", alt: "Degradê de lado" } });
    expect(parsePhotoUpload({ corte: ID, tipo: "antes", alt: "a" })).toMatchObject({ ok: true, value: { kind: "before" } });
    expect(parsePhotoUpload({ corte: ID, tipo: "depois", alt: "a" })).toMatchObject({ ok: true, value: { kind: "after" } });
    expect(parsePhotoUpload({ corte: ID, tipo: "capa", alt: "  " })).toEqual({ ok: false, kind: "invalid", fields: { alt: expect.any(String) } });
    expect(parsePhotoUpload({ corte: ID, tipo: "capa", alt: "x".repeat(201) })).toMatchObject({ ok: false, kind: "invalid" });
    expect(parsePhotoUpload({ corte: ID, tipo: "cover", alt: "a" })).toEqual({ ok: false, kind: "bad_request" });
    expect(parsePhotoUpload({ corte: ID, tipo: "capa", alt: "a", shopId: OTHER })).toEqual({ ok: false, kind: "bad_request" });
  });

  it("consent: reference 1–120 and the explicit confirmation", () => {
    expect(parsePhotoConsent({ foto: ID, referencia: " termo em papel nº 12 ", confirmacao: "sim" })).toEqual({
      ok: true,
      value: { mediaId: ID, reference: "termo em papel nº 12", confirmed: true },
    });
    expect(parsePhotoConsent({ foto: ID, referencia: "termo 12" })).toEqual({ ok: false, kind: "invalid", fields: { confirmacao: expect.any(String) } });
    expect(parsePhotoConsent({ foto: ID, referencia: "", confirmacao: "sim" })).toEqual({ ok: false, kind: "invalid", fields: { referencia: expect.any(String) } });
    expect(parsePhotoConsent({ foto: ID, referencia: "x".repeat(121), confirmacao: "sim" })).toMatchObject({ ok: false, kind: "invalid" });
    expect(parsePhotoConsent({ foto: ID, referencia: "termo", confirmacao: "talvez" })).toEqual({ ok: false, kind: "bad_request" });
    expect(parsePhotoConsent({ foto: ID, referencia: "termo", confirmacao: "sim", registradoPor: OTHER })).toEqual({ ok: false, kind: "bad_request" });
  });

  it("revoke: reason 1–200", () => {
    expect(parsePhotoRevoke({ foto: ID, motivo: " Cliente pediu " })).toEqual({ ok: true, value: { mediaId: ID, reason: "Cliente pediu" } });
    expect(parsePhotoRevoke({ foto: ID, motivo: "" })).toEqual({ ok: false, kind: "invalid", fields: { motivo: expect.any(String) } });
    expect(parsePhotoRevoke({ foto: ID, motivo: "x".repeat(201) })).toMatchObject({ ok: false, kind: "invalid" });
  });

  it("publish / unpublish / delete: only the photo id", () => {
    expect(parsePhotoTarget({ foto: ID })).toEqual({ ok: true, value: { mediaId: ID } });
    expect(parsePhotoTarget({ foto: "../x" })).toEqual({ ok: false, kind: "bad_request" });
    expect(parsePhotoTarget({ foto: ID, corte: ID })).toEqual({ ok: false, kind: "bad_request" });
  });

  it("logo upload has no text fields", () => {
    expect(parseLogoUpload({})).toEqual({ ok: true, value: {} });
    expect(parseLogoUpload({ shopId: OTHER })).toEqual({ ok: false, kind: "bad_request" });
  });
});

describe("checkUploadFile — a convenience check; the service validates the content", () => {
  it("accepts a non-empty file up to 8 MB", () => {
    const file = new File([new Uint8Array(10)], "foto.jpg", { type: "image/jpeg" });
    expect(checkUploadFile(file)).toEqual({ ok: true, file });
  });

  it("missing or empty file is invalid; above 8 MB is too large", () => {
    expect(checkUploadFile(null)).toEqual({ ok: false, code: "invalid_input" });
    expect(checkUploadFile("texto")).toEqual({ ok: false, code: "invalid_input" });
    expect(checkUploadFile(new File([], "vazio.jpg"))).toEqual({ ok: false, code: "invalid_input" });
    expect(checkUploadFile(new File([new Uint8Array(8 * 1024 * 1024 + 1)], "grande.jpg"))).toEqual({ ok: false, code: "too_large" });
  });
});

describe("free text that may carry the client's data (review 22/11)", () => {
  it.each([["Corte do cliente 85999998888"], ["fulano@example.test"], ["CPF 12345678901"]])("refuses %s in alt, reference and reason", (text) => {
    expect(parsePhotoUpload({ corte: ID, tipo: "capa", alt: text })).toMatchObject({ ok: false, fields: { alt: expect.stringContaining("telefone") } });
    expect(parsePhotoConsent({ foto: ID, referencia: text, confirmacao: "sim" })).toMatchObject({ ok: false, fields: { referencia: expect.stringContaining("telefone") } });
    expect(parsePhotoRevoke({ foto: ID, motivo: text })).toMatchObject({ ok: false, fields: { motivo: expect.stringContaining("telefone") } });
  });

  it("keeps ordinary text with short numbers", () => {
    expect(parsePhotoUpload({ corte: ID, tipo: "capa", alt: "Degradê nº 2, visto de lado" })).toMatchObject({ ok: true });
    expect(parsePhotoRevoke({ foto: ID, motivo: "Pedido do cliente em 22/11/2026" })).toMatchObject({ ok: true });
  });
});
