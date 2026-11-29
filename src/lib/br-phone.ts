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
