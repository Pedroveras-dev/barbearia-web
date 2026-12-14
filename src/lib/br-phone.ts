/**
 * Brazilian phone in E.164 digits without "+" (55 + area code + 8 or 9
 * digits), the format of ShopContent.whatsapp/phone and of
 * PLATFORM_CONTACT_WHATSAPP. Display only: it does not prove who owns the number.
 */
const BR_PHONE_DIGITS = /^55[1-9][0-9][0-9]{8,9}$/;

/** "(85) 98888-7777" / "(85) 3333-4444"; null for anything else. */
export function formatBrPhone(digits: string): string | null {
  if (!BR_PHONE_DIGITS.test(digits)) return null;
  const area = digits.slice(2, 4);
  const number = digits.slice(4);
  const split = number.length - 4;
  return `(${area}) ${number.slice(0, split)}-${number.slice(split)}`;
}

/**
 * Normalizes what a customer types ("(85) 98888-7777", "85 98888 7777",
 * "+55 85 98888-7777") into E.164 digits without "+"; null if it is not a
 * Brazilian number with area code.
 */
export function normalizeBrPhone(raw: string): string | null {
  const digits = raw.replace(/[\s().+-]/g, "");
  if (!/^\d+$/.test(digits)) return null;
  const full = digits.length === 10 || digits.length === 11 ? `55${digits}` : digits;
  return BR_PHONE_DIGITS.test(full) ? full : null;
}

/** Masked for screens and messages (guide 2.8): "(85) •••••-7777". */
export function maskBrPhone(digits: string | null): string {
  if (!digits || !BR_PHONE_DIGITS.test(digits)) return "—";
  return `(${digits.slice(2, 4)}) •••••-${digits.slice(-4)}`;
}
