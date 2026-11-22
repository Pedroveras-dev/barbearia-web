import { randomBytes } from "node:crypto";

/**
 * Object keys (MIDIA.md §2). Always generated here, on the server, under the
 * shop prefix that the database also checks. Nothing from the browser (file
 * name, declared type, path) ever becomes part of a key.
 */
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const uuidPattern = new RegExp(`^${UUID}$`);

export const isLowerUuid = (value: unknown): value is string => typeof value === "string" && uuidPattern.test(value);

function assertUuid(value: string, what: string): void {
  if (!isLowerUuid(value)) throw new Error(`Invalid ${what} for an object key`);
}

const randomName = () => randomBytes(16).toString("hex");

/** Private master of a photo: one per media id (deterministic, so the signature binds it). */
export function privateMasterKey(shopId: string, mediaId: string): string {
  assertUuid(shopId, "shop id");
  assertUuid(mediaId, "media id");
  return `shops/${shopId}/originais/${mediaId}.webp`;
}

/** Public copy of a photo: a NEW random name on every publication. */
export function newPublicPhotoKey(shopId: string): string {
  assertUuid(shopId, "shop id");
  return `shops/${shopId}/vitrine/${randomName()}.webp`;
}

export function newLogoKey(shopId: string): string {
  assertUuid(shopId, "shop id");
  return `shops/${shopId}/logo/${randomName()}.webp`;
}

/** Public object (showcase copy or logo) of exactly this shop; anything else is refused. */
export function isPublicKeyOf(shopId: string, key: string): boolean {
  if (!isLowerUuid(shopId)) return false;
  return new RegExp(`^shops/${shopId}/(vitrine|logo)/[0-9a-f]{32}\\.webp$`).test(key);
}

export function isPrivateMasterKeyOf(shopId: string, key: string): boolean {
  if (!isLowerUuid(shopId)) return false;
  return new RegExp(`^shops/${shopId}/originais/${UUID}\\.webp$`).test(key);
}

/** Any key this module can produce (storage drivers refuse everything else). */
export function isObjectKey(key: string): boolean {
  return new RegExp(`^shops/${UUID}/((vitrine|logo)/[0-9a-f]{32}|originais/${UUID})\\.webp$`).test(key);
}
