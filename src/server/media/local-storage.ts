import "server-only";

import { randomBytes } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join, resolve, sep } from "node:path";

import { publicObjectUrl, type LocalMediaConfig } from "./config";
import { isObjectKey } from "./keys";
import { signLocal } from "./local-signature";
import type { Bucket, ObjectStorage } from "./storage";

/**
 * LOCAL driver (development and tests only): `<dir>/private/<key>` and
 * `<dir>/public/<key>`. Public objects are served by `/midia/<key>` on the
 * shop's host; private ones by `/api/painel/midia/<id>?exp&sig` (signature only).
 */
export function createLocalStorage(config: LocalMediaConfig): ObjectStorage {
  const root = resolve(config.dir);

  function pathOf(bucket: Bucket, key: string): string {
    if (!isObjectKey(key)) throw new Error("Invalid object key");
    const base = join(root, bucket);
    const full = resolve(base, key);
    if (!full.startsWith(base + sep)) throw new Error("Invalid object key");
    return full;
  }

  return {
    async put(bucket, key, bytes) {
      const target = pathOf(bucket, key);
      await mkdir(dirname(target), { recursive: true });
      // Write then rename: a reader never sees a partial object.
      const temporary = `${target}.${randomBytes(6).toString("hex")}.tmp`;
      try {
        await writeFile(temporary, bytes, { flag: "wx" });
        await rename(temporary, target);
      } catch (error) {
        await rm(temporary, { force: true });
        throw error;
      }
    },

    async get(bucket, key) {
      try {
        return new Uint8Array(await readFile(pathOf(bucket, key)));
      } catch (error) {
        if (error instanceof Error && "code" in error && error.code === "ENOENT") return null;
        throw error;
      }
    },

    async delete(bucket, key) {
      await rm(pathOf(bucket, key), { force: true });
    },

    async signPrivateUrl({ shopId, mediaId, key, now }) {
      const signed = signLocal({ secret: config.signingSecret, shopId, key, now, seconds: config.signedUrlSeconds });
      return { url: `/api/painel/midia/${mediaId}?exp=${signed.exp}&sig=${signed.sig}`, expiresAt: signed.expiresAt };
    },

    publicUrl(key) {
      return publicObjectUrl(config, key);
    },
  };
}
