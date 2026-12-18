/**
 * Customer password rule (pure). Customers sign in with phone and password
 * (Jp, 17/12/2026). Shorter minimum than the staff (15), because a customer
 * account only books and cancels its own bookings; still no repeated or
 * sequential choices and never the phone itself.
 */
export const CUSTOMER_PASSWORD_MIN = 8;
export const CUSTOMER_PASSWORD_MAX = 128;

const SEQUENCES = ["0123456789".repeat(3), "abcdefghijklmnopqrstuvwxyz", "qwertyuiopasdfghjklzxcvbnm"];
const REPEATED_UNIT = /^(.{1,4})\1+$/u;
const COMMON = new Set(["12345678", "123456789", "senha123", "senha1234", "password", "abc12345", "barbearia", "11111111", "mudar123"]);

export type CustomerPasswordCheck = { ok: true; password: string } | { ok: false; reason: "too_short" | "too_long" | "too_common" | "contains_phone" };

export function checkCustomerPassword(raw: string, phoneDigits: string): CustomerPasswordCheck {
  const password = raw.normalize("NFKC");
  const length = [...password].length;
  if (length < CUSTOMER_PASSWORD_MIN) return { ok: false, reason: "too_short" };
  if (length > CUSTOMER_PASSWORD_MAX) return { ok: false, reason: "too_long" };
  const lower = password.toLowerCase();
  const reversed = [...lower].reverse().join("");
  if (COMMON.has(lower) || REPEATED_UNIT.test(lower) || SEQUENCES.some((s) => s.includes(lower) || s.includes(reversed))) return { ok: false, reason: "too_common" };
  const local = phoneDigits.slice(-8);
  if (local.length === 8 && password.replace(/\D/g, "").includes(local)) return { ok: false, reason: "contains_phone" };
  return { ok: true, password };
}

export const CUSTOMER_PASSWORD_MESSAGES: Record<Exclude<CustomerPasswordCheck, { ok: true }>["reason"], string> = {
  too_short: `A senha precisa ter pelo menos ${CUSTOMER_PASSWORD_MIN} caracteres.`,
  too_long: `A senha pode ter no máximo ${CUSTOMER_PASSWORD_MAX} caracteres.`,
  too_common: "Essa senha é fácil de adivinhar. Escolha outra.",
  contains_phone: "A senha não pode conter o seu telefone.",
};
