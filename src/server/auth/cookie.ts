import type { AuthConfig } from "./config";

/**
 * Host-only session cookie. In HTTPS the `__Host-` prefix makes the browser
 * enforce Secure, Path=/ and no Domain attribute, so the cookie of one shop's
 * host is never sent to another host. Plain HTTP is for local development only.
 */
export function sessionCookieName(config: Pick<AuthConfig, "cookieSecure">): string {
  return config.cookieSecure ? "__Host-bw_session" : "bw_session";
}

export function sessionCookieOptions(config: Pick<AuthConfig, "cookieSecure" | "sessionAbsoluteMinutes">) {
  return {
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: "lax" as const,
    path: "/",
    // Never extended: the browser drops it at the absolute limit; the server enforces both limits.
    maxAge: config.sessionAbsoluteMinutes * 60,
  };
}
