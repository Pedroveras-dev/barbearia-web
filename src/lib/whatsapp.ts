/**
 * WhatsApp links opened by a person (wa.me "click to chat"): the person sees
 * the message and sends it from their own phone. This is NOT the automated
 * WhatsApp of the guide (official API via 360dialog, a later phase): nothing
 * is sent by the system. Numbers are E.164 digits without "+".
 */
const BR_PHONE_DIGITS = /^55[1-9][0-9][0-9]{8,9}$/;
const MAX_TEXT = 1000;

/** Chat with one number, or (number null) let the person choose the contact. Null for a malformed number. */
export function whatsappLink(number: string | null, text: string): string | null {
  if (number !== null && !BR_PHONE_DIGITS.test(number)) return null;
  const query = `text=${encodeURIComponent(text.slice(0, MAX_TEXT))}`;
  return number ? `https://wa.me/${number}?${query}` : `https://wa.me/?${query}`;
}

/** Visitor → shop, from the home page: asks about the queue or a time. */
export const walkInMessage = (shopName: string) => `Olá, ${shopName}! Vi a fila pelo site e queria ser atendido. Posso ir agora?`;

/** Customer → shop, after booking: confirms by message. Never carries the private link. */
export const bookingNoticeMessage = (b: { shopName: string; when: string; service: string; barber: string; customerName: string | null }) =>
  `Olá, ${b.shopName}! ${b.customerName ? `Aqui é ${b.customerName}. ` : ""}Fiz uma reserva pelo site: ${b.service} com ${b.barber}, ${b.when}.`;

/** Shop → customer, after the shop booked for them: the private link lets the customer check or cancel. */
export const staffBookingMessage = (b: { shopName: string; when: string; service: string; link: string }) =>
  `Olá! Sua reserva na ${b.shopName} está marcada: ${b.service}, ${b.when}. Para ver, remarcar ou cancelar: ${b.link}`;

/** Shop → anyone (status, groups, direct messages): the booking link. */
export const shareBookingMessage = (shopName: string, link: string) => `Agende seu horário na ${shopName} pelo site, sem precisar ligar: ${link}`;
