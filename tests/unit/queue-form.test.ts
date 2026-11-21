import { describe, expect, it } from "vitest";

import { parseQueueForm } from "@/features/queue/contracts";

describe("parseQueueForm — what the panel form may ask for", () => {
  it("salvar with a wait in minutes", () => {
    expect(parseQueueForm({ acao: "salvar", espera: " 25 ", revisao: "3" })).toEqual({ input: { kind: "wait", waitMinutes: 25 }, expectedRevision: 3 });
  });

  it("sem-fila is an explicit wait of zero (the typed value is ignored)", () => {
    expect(parseQueueForm({ acao: "sem-fila", espera: "40", revisao: "0" })).toEqual({ input: { kind: "wait", waitMinutes: 0 }, expectedRevision: 0 });
  });

  it("pausar needs no wait", () => {
    expect(parseQueueForm({ acao: "pausar", revisao: "2" })).toEqual({ input: { kind: "pause" }, expectedRevision: 2 });
  });

  it("forged authority fields are ignored: shop, role, actor and time come from the server", () => {
    const parsed = parseQueueForm({
      acao: "salvar",
      espera: "10",
      revisao: "1",
      shopId: "00000000-0000-0000-0000-000000000000",
      papel: "owner",
      usuario: "outro",
      updatedAt: "2099-01-01T00:00:00Z",
    });
    expect(parsed).toEqual({ input: { kind: "wait", waitMinutes: 10 }, expectedRevision: 1 });
  });

  it.each([
    ["derived state as action", { acao: "cheia", espera: "10", revisao: "0" }],
    ["closed as action", { acao: "fechado", revisao: "0" }],
    ["salvar without wait", { acao: "salvar", espera: "", revisao: "0" }],
    ["text wait", { acao: "salvar", espera: "dez", revisao: "0" }],
    ["fractional wait", { acao: "salvar", espera: "2.5", revisao: "0" }],
    ["negative wait", { acao: "salvar", espera: "-5", revisao: "0" }],
    ["missing revision", { acao: "salvar", espera: "10" }],
    ["revision not a number", { acao: "salvar", espera: "10", revisao: "x" }],
  ])("rejects %s", (_label, raw) => {
    expect(parseQueueForm(raw)).toBeNull();
  });
});
