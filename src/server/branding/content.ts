import { z } from "zod";

/**
 * Public text of a shop (pure). Plain text only; React escapes it on render.
 * T11 (Jp, 29/11/2026): address and contact are written by the platform team
 * with the `shop:branding` command (validated, audited); there is no owner
 * editor yet. `demo` marks the fictitious shops A, B and C so every page says
 * so. Opening hours are NOT here: they come from the queue settings.
 */
export type ShopContent = {
  tagline?: string;
  about?: string;
  neighborhood?: string;
  /** One line, e.g. "Rua X, 100 — Centro, Fortaleza – CE". */
  address?: string;
  /** Brazilian mobile in E.164 digits without "+", e.g. "5585…" (12–13 digits). Used for a wa.me link. */
  whatsapp?: string;
  /** Brazilian phone in E.164 digits without "+" (12–13 digits). Used for a tel: link. */
  phone?: string;
  /** Fictitious demonstration shop: pages show "dados fictícios". */
  demo?: boolean;
  /**
   * Bundled art of a demonstration shop (opening photo, symbol and wordmark of the Figma prototype
   * "Barbearia Web — Protótipo Rodada 1"). Only kept together with `demo: true`; real shops use
   * their uploaded logo.
   */
  demoArt?: DemoArt;
};

export const DEMO_ARTS = ["riscado"] as const;
export type DemoArt = (typeof DEMO_ARTS)[number];

type TextKey = "tagline" | "about" | "neighborhood" | "address";
const LIMITS: Record<TextKey, number> = { tagline: 120, about: 500, neighborhood: 60, address: 160 };
/** Country code 55 + area code (2) + 8 or 9 digits. Format only: it does not prove the number is the shop's. */
export const BR_PHONE_DIGITS = /^55[1-9][0-9][0-9]{8,9}$/;

export function resolveContent(raw: unknown): ShopContent {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return {};
  const input = raw as Record<string, unknown>;
  const content: ShopContent = {};
  for (const key of Object.keys(LIMITS) as TextKey[]) {
    const value = input[key];
    if (typeof value !== "string") continue;
    const text = value.trim();
    if (text.length > 0 && text.length <= LIMITS[key]) content[key] = text;
  }
  for (const key of ["whatsapp", "phone"] as const) {
    const value = input[key];
    if (typeof value === "string" && BR_PHONE_DIGITS.test(value)) content[key] = value;
  }
  if (input.demo === true) {
    content.demo = true;
    if ((DEMO_ARTS as readonly unknown[]).includes(input.demoArt)) content.demoArt = input.demoArt as DemoArt;
  }
  return content;
}

const text = (max: number) => z.string().trim().min(1).max(max).optional();
const strictSchema = z
  .object({
    tagline: text(LIMITS.tagline),
    about: text(LIMITS.about),
    neighborhood: text(LIMITS.neighborhood),
    address: text(LIMITS.address),
    whatsapp: z.string().regex(BR_PHONE_DIGITS).optional(),
    phone: z.string().regex(BR_PHONE_DIGITS).optional(),
    demo: z.boolean().optional(),
    demoArt: z.enum(DEMO_ARTS).optional(),
  })
  .strict()
  .refine((value) => value.demoArt === undefined || value.demo === true, { path: ["demoArt"], message: "only for demo shops" });

/** Operator input: rejected when invalid instead of silently trimmed. */
export function parseContentStrict(raw: unknown): { ok: true; content: ShopContent } | { ok: false; issues: string[] } {
  const parsed = strictSchema.safeParse(raw ?? {});
  return parsed.success
    ? { ok: true, content: parsed.data }
    : { ok: false, issues: parsed.error.issues.map((issue) => `content.${issue.path.join(".")}`) };
}
