import { describe, expect, it } from "vitest";

import { resolveContent } from "@/server/branding/content";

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
});
