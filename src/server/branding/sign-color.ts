import { contrastRatio } from "./contrast";

/**
 * Background of the live sign ("letreiro") and of "Agora na cadeira", derived
 * from the shop color (Figma "Barbearia Web — Protótipo Rodada 1", Design
 * System → Cor da barbearia). The six pairs drawn there are used as they are;
 * any other shop color keeps its hue at a very dark lightness, and white text
 * on it must reach AA (4.5:1) like the pairs in the Figma.
 */
const FIGMA_PAIRS: Readonly<Record<string, string>> = {
  "#262A2F": "#16181B", // Grafite
  "#7A1F2B": "#2A1115", // Bordô
  "#1D6A4C": "#14201B", // Verde-garrafa
  "#1E3A5F": "#101B2A", // Azul-marinho
  "#8A4B1F": "#22150B", // Couro
  "#8C6A1E": "#211A0C", // Latão
};

export function signColor(shopColor: string): string {
  const exact = FIGMA_PAIRS[shopColor.toUpperCase()];
  if (exact) return exact;
  const [h, s] = toHsl(shopColor);
  const derived = fromHsl(h, Math.min(s, 0.4), 0.1);
  return contrastRatio("#FFFFFF", derived) >= 4.5 ? derived : "#16181B";
}

function toHsl(hex: string): [number, number, number] {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, s, l];
}

function fromHsl(h: number, s: number, l: number): string {
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const channel = (t: number) => {
    const x = t < 0 ? t + 1 : t > 1 ? t - 1 : t;
    const v = x < 1 / 6 ? p + (q - p) * 6 * x : x < 1 / 2 ? q : x < 2 / 3 ? p + (q - p) * (2 / 3 - x) * 6 : p;
    return Math.round(v * 255).toString(16).padStart(2, "0");
  };
  return `#${channel(h + 1 / 3)}${channel(h)}${channel(h - 1 / 3)}`.toUpperCase();
}
