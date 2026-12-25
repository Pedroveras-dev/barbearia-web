import { z } from "zod";

import { contrastRatio } from "./contrast";
import { signColor } from "./sign-color";

/**
 * Per-shop visual identity (pure). Configuration is data, never CSS: only
 * #RRGGBB colors and enumerated options are accepted, and the resolved theme
 * is turned into a fixed set of `--bw-*` custom properties. The light default
 * is the minimal "blank canvas" base from docs/design.md (team lead guidance,
 * 21/11/2026; screens awaiting evaluation). Original design source still missing (A01).
 */
export const MODES = ["light", "dark"] as const;
export const RADII = ["none", "sm", "md", "lg"] as const;
export type Mode = (typeof MODES)[number];
export type Radius = (typeof RADII)[number];

const BASE_COLORS = ["background", "surface", "text", "muted", "primary", "accent", "border"] as const;
type BaseColor = (typeof BASE_COLORS)[number];
export type ThemeColors = Record<BaseColor | "onPrimary" | "success" | "danger" | "focus", string>;
export type ResolvedTheme = { mode: Mode; colors: ThemeColors; radius: Radius; monogram: string };

const HEX = /^#[0-9A-Fa-f]{6}$/;
const MONOGRAM = /^[A-Z0-9]{1,3}$/;
const ON_PRIMARY_CANDIDATES = ["#FFFFFF", "#141414"] as const;

/** Readable defaults per mode, used when a shop has no theme or an invalid one. */
export const DEFAULT_THEMES: Record<Mode, { colors: Record<BaseColor, string> }> = {
  light: {
    // Neutral canvas: white, very light grey surfaces, dark text; graphite stands in for a shop color.
    colors: { background: "#FFFFFF", surface: "#F6F7F8", text: "#1C1F23", muted: "#50565E", primary: "#262A2F", accent: "#50565E", border: "#E3E6EA" },
  },
  dark: {
    colors: { background: "#16181D", surface: "#20232A", text: "#F2F3F5", muted: "#B5BAC2", primary: "#8FB3E8", accent: "#D9A066", border: "#3A3F48" },
  },
};

/** Status colors are fixed per mode (not configurable); used with text and icon, never alone. */
const STATUS: Record<Mode, { success: string; danger: string }> = {
  light: { success: "#1E7A46", danger: "#B42318" },
  dark: { success: "#6FD39A", danger: "#FF8B7E" },
};

/** [foreground, background, minimum ratio]: 4.5 for text (AA), 3 for UI shapes (WCAG 1.4.11). */
export const AA_PAIRS: ReadonlyArray<readonly [keyof ThemeColors, keyof ThemeColors, number]> = [
  ["text", "background", 4.5],
  ["text", "surface", 4.5],
  ["muted", "background", 4.5],
  ["muted", "surface", 4.5],
  ["onPrimary", "primary", 4.5],
  ["primary", "background", 3],
  ["primary", "surface", 3],
  ["focus", "background", 3],
];

const RADIUS_REM: Record<Radius, [string, string]> = {
  none: ["0", "0"],
  sm: ["0.25rem", "0.375rem"],
  md: ["0.5rem", "0.75rem"],
  lg: ["0.875rem", "1.25rem"],
};

export function resolveTheme(raw: unknown, shopName: string): { theme: ResolvedTheme; issues: string[] } {
  const issues: string[] = [];
  const input = isRecord(raw) ? raw : {};
  if (input.version !== 1) issues.push("version");
  const valid = input.version === 1;

  const mode = pick(valid ? input.mode : undefined, MODES, "light", "mode", valid, issues);
  const radius = pick(valid ? input.radius : undefined, RADII, "md", "radius", valid, issues);
  const monogram = resolveMonogram(valid ? input.monogram : undefined, shopName, issues);

  const defaults = DEFAULT_THEMES[mode].colors;
  const rawColors = valid && isRecord(input.colors) ? input.colors : {};
  const base = {} as Record<BaseColor, string>;
  for (const key of BASE_COLORS) {
    const value = rawColors[key];
    if (typeof value === "string" && HEX.test(value)) base[key] = value.toUpperCase();
    else {
      base[key] = defaults[key];
      if (valid) issues.push(`colors.${key}`);
    }
  }

  let colors = derive(base, mode);
  const failures = contrastFailures(colors);
  if (failures.length > 0) {
    issues.push(...failures);
    colors = derive({ ...defaults }, mode);
  }
  return { theme: { mode, colors, radius, monogram }, issues };
}

/** Fixed set of CSS custom properties; values are validated hex colors or rem lengths. */
export function themeCssVariables(theme: ResolvedTheme): Record<string, string> {
  const c = theme.colors;
  const [radius, radiusLarge] = RADIUS_REM[theme.radius];
  return {
    "--bw-bg": c.background,
    "--bw-surface": c.surface,
    "--bw-text": c.text,
    "--bw-muted": c.muted,
    "--bw-primary": c.primary,
    "--bw-on-primary": c.onPrimary,
    "--bw-accent": c.accent,
    "--bw-border": c.border,
    "--bw-success": c.success,
    "--bw-danger": c.danger,
    "--bw-focus": c.focus,
    "--bw-radius": radius,
    "--bw-radius-lg": radiusLarge,
    // Dark color of the live sign, derived from the shop's color (Figma "bw/sign").
    "--bw-sign": signColor(c.primary),
  };
}

const strictSchema = z
  .object({
    version: z.literal(1),
    mode: z.enum(MODES),
    colors: z.object(Object.fromEntries(BASE_COLORS.map((k) => [k, z.string().regex(HEX)])) as Record<BaseColor, z.ZodString>).strict(),
    radius: z.enum(RADII),
    monogram: z.string().regex(MONOGRAM).optional(),
  })
  .strict();

export type ThemeConfig = z.infer<typeof strictSchema>;

/** Operator input is rejected (not repaired) when invalid or below AA. */
export function parseThemeStrict(raw: unknown): { ok: true; theme: ThemeConfig } | { ok: false; issues: string[] } {
  const parsed = strictSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, issues: parsed.error.issues.map((i) => i.path.join(".") || i.message) };
  const upper = Object.fromEntries(BASE_COLORS.map((k) => [k, parsed.data.colors[k].toUpperCase()])) as Record<BaseColor, string>;
  const failures = contrastFailures(derive(upper, parsed.data.mode));
  if (failures.length > 0) return { ok: false, issues: failures };
  return { ok: true, theme: { ...parsed.data, colors: upper } };
}

function derive(base: Record<BaseColor, string>, mode: Mode): ThemeColors {
  const onPrimary = [...ON_PRIMARY_CANDIDATES].sort((a, b) => contrastRatio(b, base.primary) - contrastRatio(a, base.primary))[0] ?? "#FFFFFF";
  const status = STATUS[mode];
  const usable = (color: string) => contrastRatio(color, base.background) >= 3 && contrastRatio(color, base.surface) >= 3;
  return {
    ...base,
    onPrimary,
    success: usable(status.success) ? status.success : base.text,
    danger: usable(status.danger) ? status.danger : base.text,
    focus: base.text,
  };
}

function contrastFailures(colors: ThemeColors): string[] {
  return AA_PAIRS.filter(([fg, bg, min]) => contrastRatio(colors[fg], colors[bg]) < min).map(([fg, bg]) => `contrast:${fg}/${bg}`);
}

function pick<T extends string>(value: unknown, allowed: readonly T[], fallback: T, name: string, report: boolean, issues: string[]): T {
  if (typeof value === "string" && (allowed as readonly string[]).includes(value)) return value as T;
  if (report) issues.push(name);
  return fallback;
}

const STOPWORDS = new Set(["de", "da", "do", "das", "dos", "e"]);

function resolveMonogram(value: unknown, shopName: string, issues: string[]): string {
  if (typeof value === "string" && MONOGRAM.test(value.trim().toUpperCase())) return value.trim().toUpperCase();
  if (value !== undefined) issues.push("monogram");
  const words = shopName
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .split(/[^A-Za-z0-9]+/)
    .filter((word) => word && !STOPWORDS.has(word.toLowerCase()));
  return words.slice(0, 2).map((word) => word[0]?.toUpperCase()).join("") || "B";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
