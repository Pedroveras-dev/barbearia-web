import { readFileSync } from "node:fs";

import { describe, expect, it } from "vitest";

import { contrastRatio } from "@/server/branding/contrast";
import { AA_PAIRS, DEFAULT_THEMES, parseThemeStrict, resolveTheme, themeCssVariables } from "@/server/branding/theme";

const demo = (shop: "a" | "b") => JSON.parse(readFileSync(`scripts/themes/barbearia-${shop}.json`, "utf8")).theme;

describe("contrastRatio (WCAG 2.x relative luminance)", () => {
  it("matches reference values", () => {
    expect(contrastRatio("#000000", "#FFFFFF")).toBeCloseTo(21, 1);
    expect(contrastRatio("#FFFFFF", "#FFFFFF")).toBeCloseTo(1, 5);
    expect(contrastRatio("#767676", "#FFFFFF")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#777777", "#FFFFFF")).toBeLessThan(4.5);
  });
});

describe("resolveTheme", () => {
  it.each(["a", "b"] as const)("accepts demo theme %s without issues and meets AA on every pair", (shop) => {
    const { theme, issues } = resolveTheme(demo(shop), "Barbearia");
    expect(issues).toEqual([]);
    for (const [fg, bg, min] of AA_PAIRS) {
      expect(contrastRatio(theme.colors[fg], theme.colors[bg]), `${fg} on ${bg}`).toBeGreaterThanOrEqual(min);
    }
  });

  it("gives A and B different identities", () => {
    const a = resolveTheme(demo("a"), "A").theme;
    const b = resolveTheme(demo("b"), "B").theme;
    expect(a.colors.primary).not.toBe(b.colors.primary);
    expect([a.mode, b.mode]).toEqual(["dark", "light"]);
  });

  it.each([undefined, null, "x", 42, [], {}, { version: 2 }])("falls back to the default theme for %j", (raw) => {
    const { theme, issues } = resolveTheme(raw, "Barbearia Zeta");
    expect(theme.colors).toMatchObject(DEFAULT_THEMES.light.colors);
    expect(theme.monogram).toBe("BZ");
    expect(issues.length).toBeGreaterThan(0);
  });

  it.each([
    "red",
    "#FFF",
    "#12345G",
    "#000000;}body{display:none",
    "url(https://evil.example/x.png)",
    "var(--x)",
    "expression(alert(1))",
    "#000000 !important",
  ])("rejects the non-hex color %j and keeps a predictable palette", (bad) => {
    const raw = { ...demo("b"), colors: { ...demo("b").colors, primary: bad } };
    const { theme, issues } = resolveTheme(raw, "B");
    expect(theme.colors.primary).toMatch(/^#[0-9A-F]{6}$/);
    expect(issues).toContain("colors.primary");
  });

  it("replaces a palette that fails AA with the default palette of the same mode", () => {
    const raw = { ...demo("b"), colors: { ...demo("b").colors, muted: "#C0C0C0" } };
    const { theme, issues } = resolveTheme(raw, "B");
    expect(theme.colors).toMatchObject(DEFAULT_THEMES.light.colors);
    expect(issues).toContain("contrast:muted/background");
  });

  it("keeps valid non-color settings when the palette falls back", () => {
    const raw = { ...demo("a"), colors: { ...demo("a").colors, text: "#222D3B" } };
    const { theme } = resolveTheme(raw, "A");
    expect(theme).toMatchObject({ mode: "dark", radius: "sm", monogram: "A", colors: DEFAULT_THEMES.dark.colors });
  });

  it("derives onPrimary with the best contrast", () => {
    expect(resolveTheme(demo("a"), "A").theme.colors.onPrimary).toBe("#141414");
    expect(resolveTheme(demo("b"), "B").theme.colors.onPrimary).toBe("#FFFFFF");
  });

  it("sanitizes the monogram and ignores unknown keys", () => {
    const raw = { ...demo("a"), monogram: "<b>", style: "body{}", radius: "huge" };
    const { theme, issues } = resolveTheme(raw, "Navalha de Ouro");
    expect(theme.monogram).toBe("NO");
    expect(theme.radius).toBe("md");
    expect(issues).toEqual(expect.arrayContaining(["monogram", "radius"]));
    expect(JSON.stringify(theme)).not.toContain("body{}");
  });
});

describe("themeCssVariables", () => {
  it("emits only known --bw-* variables with safe values", () => {
    const vars = themeCssVariables(resolveTheme(demo("a"), "A").theme);
    for (const [name, value] of Object.entries(vars)) {
      expect(name).toMatch(/^--bw-[a-z-]+$/);
      expect(value).toMatch(/^(#[0-9A-F]{6}|[0-9.]+rem|0)$/);
    }
    expect(vars["--bw-primary"]).toBe("#E2A65B");
  });
});

describe("parseThemeStrict (operator input)", () => {
  it("accepts the demo files", () => {
    expect(parseThemeStrict(demo("a")).ok).toBe(true);
  });

  it("rejects invalid colors, unknown keys and AA failures instead of fixing them", () => {
    expect(parseThemeStrict({ ...demo("a"), extra: 1 }).ok).toBe(false);
    expect(parseThemeStrict({ ...demo("a"), colors: { ...demo("a").colors, primary: "red" } }).ok).toBe(false);
    const lowContrast = parseThemeStrict({ ...demo("b"), colors: { ...demo("b").colors, muted: "#C0C0C0" } });
    expect(lowContrast.ok ? [] : lowContrast.issues).toContain("contrast:muted/background");
  });
});
