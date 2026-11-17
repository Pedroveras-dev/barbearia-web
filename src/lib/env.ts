import { z } from "zod";

import { isValidRootDomain } from "./hostname";

const serverEnvSchema = z.object({
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
});

const platformEnvSchema = z.object({
  // Root domain whose subdomains are tenants (e.g. "barbearia.test", "localhost").
  PLATFORM_ROOT_DOMAIN: z.string().refine(isValidRootDomain, "Invalid root domain"),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;
export type PlatformEnv = z.infer<typeof platformEnvSchema>;

function parseEnv<T>(schema: z.ZodType<T>): T {
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const fields = parsed.error.issues.map((issue) => issue.path.join(".")).join(", ");
    throw new Error(`Invalid server environment: ${fields}`);
  }
  return parsed.data;
}

let serverEnv: ServerEnv | undefined;
let platformEnv: PlatformEnv | undefined;

/**
 * Validated server-side environment, read lazily so pages that do not touch the
 * database can still be built without credentials.
 * Never expose these values through NEXT_PUBLIC_* or logs.
 */
export function getServerEnv(): ServerEnv {
  serverEnv ??= parseEnv(serverEnvSchema);
  return serverEnv;
}

export function getPlatformEnv(): PlatformEnv {
  platformEnv ??= parseEnv(platformEnvSchema);
  return platformEnv;
}
