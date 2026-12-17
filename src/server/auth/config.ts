import { z } from "zod";

const minutes = (fallback: number) => z.coerce.number().int().positive().max(10_080).default(fallback);

const schema = z
  .object({
    NODE_ENV: z.string().optional(),
    AUTH_SESSION_ABSOLUTE_MINUTES: minutes(480),
    AUTH_SESSION_IDLE_MINUTES: minutes(60),
    AUTH_LOGIN_MAX_FAILURES: z.coerce.number().int().positive().max(100).default(5),
    AUTH_LOGIN_WINDOW_MINUTES: minutes(15),
    AUTH_LOGIN_LOCK_MINUTES: minutes(15),
    AUTH_PASSWORD_TOKEN_MINUTES: minutes(15),
    AUTH_COOKIE_SECURE: z.enum(["true", "false"]).default("true"),
    AUTH_SECOND_FACTOR_KEY: z
      .string()
      .regex(/^[0-9a-f]{64}$/i)
      .optional(),
  })
  .refine((env) => env.AUTH_SESSION_IDLE_MINUTES <= env.AUTH_SESSION_ABSOLUTE_MINUTES, {
    path: ["AUTH_SESSION_IDLE_MINUTES"],
  })
  .refine((env) => !(env.NODE_ENV === "production" && env.AUTH_COOKIE_SECURE === "false"), {
    path: ["AUTH_COOKIE_SECURE"],
  });

/** Initial values decided by Jp on 17/11/2026; adjustable after the pilot. */
export type AuthConfig = {
  sessionAbsoluteMinutes: number;
  sessionIdleMinutes: number;
  loginMaxFailures: number;
  loginWindowMinutes: number;
  loginLockMinutes: number;
  passwordTokenMinutes: number;
  /** HTTPS: `Secure` + `__Host-` cookie. `false` only for local HTTP development. */
  cookieSecure: boolean;
  /** 32-byte key (hex) that encrypts authenticator secrets; without it two-step verification cannot be turned on. */
  secondFactorKey: string | null;
};

export function parseAuthConfig(env: Record<string, string | undefined>): AuthConfig {
  const parsed = schema.safeParse(env);
  if (!parsed.success) {
    const fields = parsed.error.issues.map((issue) => issue.path.join(".")).join(", ");
    throw new Error(`Invalid auth configuration: ${fields}`);
  }
  const e = parsed.data;
  return {
    sessionAbsoluteMinutes: e.AUTH_SESSION_ABSOLUTE_MINUTES,
    sessionIdleMinutes: e.AUTH_SESSION_IDLE_MINUTES,
    loginMaxFailures: e.AUTH_LOGIN_MAX_FAILURES,
    loginWindowMinutes: e.AUTH_LOGIN_WINDOW_MINUTES,
    loginLockMinutes: e.AUTH_LOGIN_LOCK_MINUTES,
    passwordTokenMinutes: e.AUTH_PASSWORD_TOKEN_MINUTES,
    cookieSecure: e.AUTH_COOKIE_SECURE === "true",
    secondFactorKey: e.AUTH_SECOND_FACTOR_KEY ?? null,
  };
}

let cached: AuthConfig | undefined;

export function getAuthConfig(): AuthConfig {
  cached ??= parseAuthConfig(process.env);
  return cached;
}
