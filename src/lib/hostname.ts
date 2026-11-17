const MAX_HOSTNAME_LENGTH = 253;
const LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

/** Lowercase ASCII DNS name: dot-separated labels, no trailing dot. */
export function isValidHostname(hostname: string): boolean {
  if (hostname.length === 0 || hostname.length > MAX_HOSTNAME_LENGTH) return false;
  return hostname.split(".").every((label) => LABEL.test(label));
}

/** Validates the configured platform root domain (e.g. "barbearia.test", "localhost"). */
export function isValidRootDomain(rootDomain: string): boolean {
  return rootDomain === rootDomain.toLowerCase() && isValidHostname(rootDomain);
}
