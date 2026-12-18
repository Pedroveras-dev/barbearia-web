/**
 * The private links of the bookings made on this device (Jp, 17/12/2026:
 * the customer has no login, so "Minhas reservas" are the links this browser
 * keeps). Each link is the proof of one booking, as on /reserva/<token>.
 */
const KEY = "bw-reservas";
export const MY_BOOKINGS_CHANGED = "bw-reservas-alteradas";
const TOKEN = /^[A-Za-z0-9_-]{43}$/;

export function readMyTokens(): string[] {
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(value) ? value.filter((t): t is string => typeof t === "string" && TOKEN.test(t)).slice(-10) : [];
  } catch {
    return [];
  }
}

function write(tokens: string[]): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(tokens.slice(-10)));
    window.dispatchEvent(new Event(MY_BOOKINGS_CHANGED));
  } catch {
    // Private mode: the link still works; the list is just not kept.
  }
}

export function rememberToken(token: string): void {
  if (!TOKEN.test(token)) return;
  const tokens = readMyTokens();
  if (!tokens.includes(token)) write([...tokens, token]);
}

export function forgetTokens(gone: string[]): void {
  if (gone.length > 0) write(readMyTokens().filter((t) => !gone.includes(t)));
}
