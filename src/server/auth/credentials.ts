/**
 * Username and password rules (pure). Policy for single-factor password
 * authentication without MFA (Phase 1), following NIST SP 800-63B-4 and
 * OWASP ASVS 5.0: length over composition, no forced rotation, blocklist and
 * context words, paste and password managers allowed. See docs/claude/AUTENTICACAO.md.
 */
export const PASSWORD_MIN = 15;
export const PASSWORD_MAX = 128;

const USERNAME = /^[a-z0-9][a-z0-9._-]{1,30}[a-z0-9]$/;

/** Normalized identifier, unique per shop; null when outside the allowed format. */
export function normalizeUsername(raw: string): string | null {
  const value = raw.normalize("NFKC").trim().toLowerCase();
  return USERNAME.test(value) ? value : null;
}

export type PasswordPolicyResult =
  | { ok: true; password: string }
  | { ok: false; reason: "too_short" | "too_long" | "too_common" | "contains_context" };

export type PasswordContext = { username: string; shopSlug: string };

// Small offline blocklist of long but common choices. A breached-password
// check (large offline list or k-anonymity service) is still pending.
const BLOCKLIST = new Set([
  "senhasenhasenha",
  "minhasenhasegura",
  "minhasenha123456",
  "minhanovasenha123",
  "senha1234567890",
  "barbeariabarbearia",
  "passwordpassword",
  "password12345678",
  "iloveyouiloveyou",
  "trocarsenha12345",
  "mudarasenha12345",
]);
const SEQUENCES = ["0123456789".repeat(4), "abcdefghijklmnopqrstuvwxyz".repeat(2), "qwertyuiopasdfghjklzxcvbnm"];
const REPEATED_UNIT = /^(.{1,6})\1+$/u;

/** Checks the policy and returns the NFKC-normalized password to hash or verify. */
export function checkPasswordPolicy(raw: string, context: PasswordContext): PasswordPolicyResult {
  const password = normalizePassword(raw);
  const length = [...password].length;
  if (length < PASSWORD_MIN) return { ok: false, reason: "too_short" };
  if (length > PASSWORD_MAX) return { ok: false, reason: "too_long" };

  const lower = password.toLowerCase();
  if (BLOCKLIST.has(lower) || REPEATED_UNIT.test(lower) || isSequence(lower)) return { ok: false, reason: "too_common" };
  if ([context.username, context.shopSlug].some((word) => word.length >= 3 && lower.includes(word.toLowerCase()))) {
    return { ok: false, reason: "contains_context" };
  }
  return { ok: true, password };
}

/** Same normalization at set and verify time, so equivalent Unicode input matches. */
export function normalizePassword(raw: string): string {
  return raw.normalize("NFKC");
}

function isSequence(lower: string): boolean {
  const reversed = [...lower].reverse().join("");
  return SEQUENCES.some((sequence) => sequence.includes(lower) || sequence.includes(reversed));
}
