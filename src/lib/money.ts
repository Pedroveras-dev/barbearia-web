/**
 * Money is always an integer number of cents (guide §2.5). These helpers never
 * use floating point for amounts: percentages are whole numbers and every
 * division states its rounding direction.
 */
export type Cents = number;

export function isCents(value: unknown): value is Cents {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

/** `percent`% of `cents`, rounded UP to the next cent (deposit rule: "arredondamento para cima"). */
export function percentCeil(cents: Cents, percent: number): Cents {
  assertInputs(cents, percent);
  return Math.floor((cents * percent + 99) / 100);
}

/** `percent`% of `cents`, rounded DOWN (used for amounts kept from the customer: rounding favors them). */
export function percentFloor(cents: Cents, percent: number): Cents {
  assertInputs(cents, percent);
  return Math.floor((cents * percent) / 100);
}

const brl = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" });

/** "R$ 12,50" (non-breaking space as Intl produces it). */
export function formatBrl(cents: Cents): string {
  if (!isCents(cents)) throw new RangeError("Invalid amount in cents");
  return brl.format(cents / 100);
}

/** Parses "35", "35,5", "35,50" or "1.234,56" (reais) into cents; null if malformed or out of range. */
export function parseBrlInput(raw: string, maxCents = 10_000_000): Cents | null {
  const text = raw.trim().replace(/^R\$\s*/i, "");
  const match = /^(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{1,2}))?$/.exec(text);
  if (!match) return null;
  const reais = Number((match[1] ?? "0").replace(/\./g, ""));
  const fraction = Number(((match[2] ?? "") + "00").slice(0, 2));
  const cents = reais * 100 + fraction;
  return Number.isSafeInteger(cents) && cents <= maxCents ? cents : null;
}

function assertInputs(cents: Cents, percent: number): void {
  if (!isCents(cents)) throw new RangeError("Invalid amount in cents");
  if (!Number.isInteger(percent) || percent < 0 || percent > 100) throw new RangeError("Percent must be an integer from 0 to 100");
}
