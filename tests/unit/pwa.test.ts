import { describe, expect, it } from "vitest";

import { DEFAULT_THEMES } from "@/server/branding/theme";
import { isIconSize, serviceWorkerSource, shopManifest } from "@/server/pwa/manifest";

const theme = { mode: "light" as const, colors: { ...DEFAULT_THEMES.light.colors, onPrimary: "#FFFFFF", success: "#1A7F37", danger: "#B42318", focus: "#1D4ED8" }, radius: "md" as const, monogram: "BA" };

describe("PWA per shop", () => {
  it("names the app after the shop and starts on its own home", () => {
    const manifest = shopManifest({ name: "Barbearia A (fictícia)" }, theme);
    expect(manifest).toMatchObject({ name: "Barbearia A (fictícia)", start_url: "/acesso", scope: "/", display: "standalone", lang: "pt-BR", theme_color: theme.colors.primary });
    expect(manifest.icons.map((i) => i.sizes)).toEqual(["192x192", "192x192", "512x512", "512x512"]);
    expect(shopManifest({ name: "x".repeat(40) }, theme).short_name.length).toBeLessThanOrEqual(24);
  });

  it("accepts only the published icon sizes", () => {
    expect(isIconSize("192")).toBe(true);
    expect(isIconSize("512")).toBe(true);
    expect(isIconSize("1000")).toBe(false);
    expect(isIconSize("../x")).toBe(false);
  });

  it("the service worker caches only the offline page and icons, never panel, booking or API answers", () => {
    const source = serviceWorkerSource();
    expect(source).toContain('const SHELL = ["/offline", "/icone/192", "/icone/512"]');
    expect(source.match(/cache\.put|cache\.add\(/g)).toBeNull();
    expect(source).not.toMatch(/painel|reserva|api/);
  });
});
