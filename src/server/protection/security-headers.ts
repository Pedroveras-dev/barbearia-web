/**
 * Security headers for every response that goes through the proxy (audit
 * achado 2, plan C1.5). Pure. HSTS is not here: it belongs to the reverse
 * proxy that terminates HTTPS (plan C0.1).
 *
 * CSP without nonce, on purpose: the Next.js 16 guide states that Partial
 * Prerendering (Cache Components, used by this project) is incompatible with
 * nonce-based CSP, because the prerendered shell's inline scripts cannot carry
 * a per-request nonce. So scripts need 'unsafe-inline'; the policy still
 * blocks framing, plugins, foreign scripts/styles/fonts/connections, <base>
 * hijacking and form posts to other sites. Inline style attributes are needed
 * by the per-shop theme. See docs/claude/SEGURANCA.md.
 */
export type CspMode = "report-only" | "enforce" | "off";

export type HeaderOptions = {
  cspMode: CspMode;
  /** Plain HTTP only in local development; elsewhere upgrade-insecure-requests is added. */
  https: boolean;
  /** next dev needs eval for its error overlay; production never does. */
  development: boolean;
  /** Origin of the public R2 bucket (photos and logos), when configured. */
  mediaOrigin: string | null;
};

export function contentSecurityPolicy(options: Omit<HeaderOptions, "cspMode">): string {
  const media = options.mediaOrigin ? ` ${options.mediaOrigin}` : "";
  const directives = [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${options.development ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob:${media}`,
    "font-src 'self'",
    "connect-src 'self'",
    "manifest-src 'self'",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ];
  if (options.https) directives.push("upgrade-insecure-requests");
  return directives.join("; ");
}

export function securityHeaders(options: HeaderOptions & { privatePath: boolean }): Record<string, string> {
  const headers: Record<string, string> = {
    "x-content-type-options": "nosniff",
    "x-frame-options": "DENY",
    // The panel and the login never pass their address to another site.
    "referrer-policy": options.privatePath ? "no-referrer" : "strict-origin-when-cross-origin",
    "permissions-policy": "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()",
    "cross-origin-opener-policy": "same-origin",
  };
  if (options.cspMode !== "off") {
    const name = options.cspMode === "enforce" ? "content-security-policy" : "content-security-policy-report-only";
    headers[name] = contentSecurityPolicy(options);
  }
  return headers;
}

/** Origin of an https URL (the public media base), or null when absent or not https. */
export function httpsOrigin(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" ? url.origin : null;
  } catch {
    return null;
  }
}
