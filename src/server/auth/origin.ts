/**
 * CSRF defense for mutations: the browser's Origin must name the same host:port
 * as the Host header. Stricter than the Next.js built-in check, which lets a
 * request without Origin through and prefers X-Forwarded-Host (not trusted, D-J08).
 */
export function isSameOriginRequest(origin: string | null, host: string | null): boolean {
  if (!origin || origin === "null" || !host) return false;
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    return false;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return false;
  return url.host === host.trim().toLowerCase();
}
