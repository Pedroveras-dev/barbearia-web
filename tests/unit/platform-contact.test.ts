import { describe, expect, it } from "vitest";

import { platformContactLinks } from "@/features/platform/contact";

describe("platformContactLinks — only the contact the team configured", () => {
  it("builds WhatsApp (wa.me) and e-mail (mailto:) links", () => {
    expect(platformContactLinks({ whatsapp: "5585988887777", email: "contato@exemplo.test" })).toEqual([
      { kind: "whatsapp", label: "WhatsApp", display: "(85) 98888-7777", href: "https://wa.me/5585988887777" },
      { kind: "email", label: "E-mail", display: "contato@exemplo.test", href: "mailto:contato@exemplo.test" },
    ]);
  });

  it("shows only what exists", () => {
    expect(platformContactLinks({ whatsapp: null, email: "contato@exemplo.test" }).map((l) => l.kind)).toEqual(["email"]);
    expect(platformContactLinks({ whatsapp: "5585988887777", email: null }).map((l) => l.kind)).toEqual(["whatsapp"]);
  });

  it("returns nothing when no contact is configured (no placeholder)", () => {
    expect(platformContactLinks({ whatsapp: null, email: null })).toEqual([]);
  });

  it("drops a malformed number instead of linking it", () => {
    expect(platformContactLinks({ whatsapp: "85 9888", email: null })).toEqual([]);
  });
});
