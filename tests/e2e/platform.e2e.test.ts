import { describe, expect, it } from "vitest";

import { E2E_PORT } from "./global-setup";
import { get } from "./http";

/**
 * T11 content over HTTP: platform page (Phase 1 only, contact only when
 * configured, demo links outside production) and public info of the shops.
 * The server runs with APP_ENV=local, DEMO_SHOP_SLUGS=a,b,inexistente and no
 * platform contact (global-setup).
 */
const PLATFORM = "barbearia.test";
const A = "a.barbearia.test";
const B = "b.barbearia.test";

describe("platform page", () => {
  it("describes what Phase 1 delivers, with the product name and no future feature or price", async () => {
    const res = await get("/", { host: PLATFORM });
    expect(res.status).toBe(200);
    expect(res.body).toMatch(/<h1[^>]*>Barbearia Web<\/h1>/);
    for (const text of ["O que a primeira fase entrega", "Um site para cada barbearia", "Vitrine de cortes", "Termômetro da fila", "Painel da equipe"]) {
      expect(res.body).toContain(text);
    }
    for (const state of ["Sem fila", "Fila normal", "Fila cheia", "Pausa", "Fechado", "Desatualizado"]) expect(res.body).toContain(state);
    expect(res.body).not.toMatch(/R\$|\bPix\b|[Aa]gendamento|[Dd]epoimento/);
  });

  it("shows no contact section when the platform contact is not configured", async () => {
    const res = await get("/", { host: PLATFORM });
    expect(res.body).not.toContain('id="contato"');
    expect(res.body).not.toContain("wa.me");
    expect(res.body).not.toContain("mailto:");
  });

  it("links the fictitious shops on their own hosts (port of the request kept), skipping unknown slugs", async () => {
    for (const host of [PLATFORM, `www.${PLATFORM}`]) {
      const res = await get("/", { host: `${host}:${E2E_PORT}` });
      expect(res.status).toBe(200);
      expect(res.body).toContain("Barbearias de demonstração");
      expect(res.body).toContain("Barbearia fictícia (demonstração)");
      for (const slug of ["a", "b"]) {
        expect(res.body).toContain(`href="http://${slug}.${PLATFORM}:${E2E_PORT}/"`);
        expect(res.body).toContain(`href="http://${slug}.${PLATFORM}:${E2E_PORT}/cortes"`);
      }
      expect(res.body).not.toContain(`inexistente.${PLATFORM}`);
      expect(res.body).not.toContain(`quebrada.${PLATFORM}`);
    }
  });

  it("never builds the demo links from X-Forwarded-Host", async () => {
    const res = await get("/", { host: `${PLATFORM}:${E2E_PORT}`, "x-forwarded-host": "evil.tld" });
    expect(res.body).not.toContain("evil.tld");
  });

  it("shows the local environment strip on the platform and on shop pages", async () => {
    for (const host of [PLATFORM, A]) expect((await get("/", { host })).body).toContain("Ambiente local — dados fictícios");
  });
});

describe("shop public info", () => {
  it("A shows its own demo label, address and hours, never B's", async () => {
    const res = await get("/", { host: A });
    expect(res.status).toBe(200);
    expect(res.body).toContain("Barbearia fictícia — dados de demonstração");
    expect(res.body).toContain("Bairro fictício A, Fortaleza – CE");
    expect(res.body).not.toContain("Bairro fictício B, Fortaleza – CE");
    expect(res.body).toContain("Endereço e horário"); // no contact for demo shops, so the heading does not promise one
    expect(res.body).toContain("Horário de funcionamento");
    expect(res.body).toContain("Aberto 24 horas");
    expect(res.body).toContain("Feriados podem alterar o horário.");
    // Demo shops publish no phone or WhatsApp (a number could belong to a real person).
    expect(res.body).not.toContain("wa.me");
    expect(res.body).not.toContain("tel:");
  });

  it("B shows its own address, never A's", async () => {
    const res = await get("/", { host: B });
    expect(res.body).toContain("Bairro fictício B, Fortaleza – CE");
    expect(res.body).not.toContain("Bairro fictício A, Fortaleza – CE");
  });

  it("the demo label is also on the catalog and on a haircut page", async () => {
    for (const path of ["/cortes", "/cortes?categoria=degrade", "/cortes/degrade-navalhado"]) {
      expect((await get(path, { host: A })).body, path).toContain("Barbearia fictícia — dados de demonstração");
    }
  });

  it("a shop that is not marked as demo and has no info shows neither", async () => {
    const res = await get("/", { host: `quebrada.${PLATFORM}` });
    expect(res.status).toBe(200);
    expect(res.body).not.toContain("dados de demonstração");
    expect(res.body).not.toContain('id="informacoes"');
  });
});
