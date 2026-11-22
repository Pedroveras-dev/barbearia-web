import "server-only";

import { getMediaConfig, type MediaConfig } from "./config";
import { createLocalStorage } from "./local-storage";
import { createR2Storage } from "./r2-storage";

/**
 * Object storage port (MIDIA.md §5). Two buckets: "private" (photo masters,
 * read only through short-lived signed URLs) and "public" (showcase copies
 * and logos). Drivers refuse any key not produced by ./keys.
 */
export type Bucket = "private" | "public";

export interface ObjectStorage {
  put(bucket: Bucket, key: string, bytes: Uint8Array): Promise<void>;
  /** null when the object does not exist. */
  get(bucket: Bucket, key: string): Promise<Uint8Array | null>;
  /** Idempotent: deleting a missing object succeeds. */
  delete(bucket: Bucket, key: string): Promise<void>;
  /** Short-lived URL of a private master (validity from MEDIA_SIGNED_URL_SECONDS). */
  signPrivateUrl(input: { shopId: string; mediaId: string; key: string; now: Date }): Promise<{ url: string; expiresAt: Date }>;
  publicUrl(key: string): string;
}

/** Cache-Control of every public object (residual window after a removal: MIDIA.md §4). */
export const PUBLIC_CACHE_CONTROL = "public, max-age=600";
export const PRIVATE_CACHE_CONTROL = "private, no-store";
export const WEBP = "image/webp";

export function createStorage(config: MediaConfig): ObjectStorage {
  return config.driver === "local" ? createLocalStorage(config) : createR2Storage(config);
}

let cached: { value: ObjectStorage | null } | undefined;

/** Storage from the environment, or null when MEDIA_STORAGE is unset. */
export function getMediaStorage(): ObjectStorage | null {
  if (!cached) {
    const config = getMediaConfig();
    cached = { value: config ? createStorage(config) : null };
  }
  return cached.value;
}
