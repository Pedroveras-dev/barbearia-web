import { describe, expect, it } from "vitest";

import { parseContentStrict, resolveContent } from "@/server/branding/content";

describe("resolveContent (public text per shop)", () => {
  it("keeps trimmed plain text within limits", () => {
    expect(resolveContent({ tagline: "  Corte clássico.  ", about: "Texto", neighborhood: "Centro" })).toEqual({
      tagline: "Corte clássico.",
      about: "Texto",
      neighborhood: "Centro",
    });
  });

  it("drops invalid, empty or oversized fields instead of failing", () => {
    expect(resolveContent({ tagline: "x".repeat(200), about: 3, neighborhood: "   " })).toEqual({});
    expect(resolveContent(null)).toEqual({});
    expect(resolveContent("texto")).toEqual({});
  });

  it("never carries markup semantics: text is kept as-is for React to escape", () => {
    expect(resolveContent({ tagline: "<script>alert(1)</script>" }).tagline).toBe("<script>alert(1)</script>");
  });

  it("keeps address, Brazilian phone digits and the demo flag (T11)", () => {
    expect(
      resolveContent({ address: " Endereço fictício, 100 ", whatsapp: "5585900000001", phone: "558530000001", demo: true }),
    ).toEqual({ address: "Endereço fictício, 100", whatsapp: "5585900000001", phone: "558530000001", demo: true });
  });

  it("drops malformed numbers, an oversized address and a non-boolean demo flag", () => {
    expect(
      resolveContent({ address: "x".repeat(161), whatsapp: "+5585900000001", phone: "(85) 3000-0001", demo: "true" }),
    ).toEqual({});
    expect(resolveContent({ whatsapp: "javascript:alert(1)", phone: "5505900000001", demo: false })).toEqual({});
  });
});

describe("parseContentStrict (operator input, T11 fields)", () => {
  it("accepts the fictitious demo content of A, B and C", () => {
    expect(parseContentStrict({ address: "Endereço fictício, 100 — Bairro fictício A, Fortaleza – CE (demonstração)", demo: true }).ok).toBe(true);
  });

  it("rejects malformed numbers and unknown fields instead of trimming them", () => {
    const result = parseContentStrict({ whatsapp: "85 99999-0000", phone: "123", demo: "sim", email: "x@y.z" });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.issues).toEqual(expect.arrayContaining(["content.whatsapp", "content.phone", "content.demo"]));
  });
});

describe("demoArt (Figma prototype art, demonstration shops only)", () => {
  it("keeps a known art only together with demo: true", () => {
    expect(resolveContent({ demo: true, demoArt: "riscado" })).toEqual({ demo: true, demoArt: "riscado" });
    expect(resolveContent({ demoArt: "riscado" })).toEqual({});
    expect(resolveContent({ demo: true, demoArt: "outra" })).toEqual({ demo: true });
  });
  it("refuses demoArt without demo in operator input", () => {
    expect(parseContentStrict({ demoArt: "riscado" }).ok).toBe(false);
    expect(parseContentStrict({ demo: true, demoArt: "riscado" }).ok).toBe(true);
  });
});
