import "server-only";

import { getMediaConfig, publicObjectUrl } from "./config";

/**
 * Public URL of a stored public object, or null when media storage is not
 * configured (then no upload is shown). Light on purpose: the catalog reads
 * it without loading any storage SDK. An invalid configuration throws.
 */
export function showcaseUrl(key: string): string | null {
  const config = getMediaConfig();
  return config ? publicObjectUrl(config, key) : null;
}
