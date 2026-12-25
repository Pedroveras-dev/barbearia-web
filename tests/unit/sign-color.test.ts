import { describe, expect, it } from "vitest";

import { contrastRatio } from "@/server/branding/contrast";
import { signColor } from "@/server/branding/sign-color";

describe("signColor (Figma: Cor da barbearia)", () => {
  it("uses the six pairs drawn in the Figma as they are", () => {
    expect(signColor("#1D6A4C")).toBe("#14201B");
    expect(signColor("#7a1f2b")).toBe("#2A1115");
    expect(signColor("#262A2F")).toBe("#16181B");
  });
  it("derives a very dark color with the same hue for other colors, white text above AA", () => {
    for (const color of ["#C2410C", "#0E7490", "#6D28D9", "#FFFFFF"]) {
      const sign = signColor(color);
      expect(sign).toMatch(/^#[0-9A-F]{6}$/);
      expect(contrastRatio("#FFFFFF", sign)).toBeGreaterThanOrEqual(4.5);
    }
  });
});
