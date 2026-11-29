import type { AppEnv } from "@/lib/site-env";
import { classifyHost, normalizeHost } from "@/server/tenant/host";

/**
 * Link from the platform page to a fictitious shop (pure). The origin comes
 * only from the request's raw `Host` header, which must be the platform
 * itself (`<root>` or `www.<root>`); X-Forwarded-Host is never consulted
 * (D-J08). The port of that Host is kept so local servers keep working.
 * Never links anything in production. Returns null when anything is off.
 */
export function buildDemoShopUrl(input: {
  rawHost: string | null;
  rootDomain: string;
  appEnv: AppEnv;
  slug: string;
  path?: "/" | "/cortes";
}): string | null {
  if (input.appEnv === "production") return null;
  const raw = input.rawHost?.trim() ?? "";
  if (classifyHost(normalizeHost(raw), input.rootDomain).kind !== "platform") return null;

  const target = `${input.slug}.${input.rootDomain}`;
  const classified = classifyHost(normalizeHost(target), input.rootDomain);
  if (classified.kind !== "tenant" || classified.slug !== input.slug) return null;

  // normalizeHost already rejected an invalid port; here it is only copied.
  const port = /:(\d{1,5})$/.exec(raw)?.[1];
  const scheme = input.appEnv === "local" ? "http" : "https";
  return `${scheme}://${target}${port ? `:${port}` : ""}${input.path ?? "/"}`;
}
