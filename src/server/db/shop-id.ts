import { z } from "zod";

declare const shopIdBrand: unique symbol;

/** A shop id obtained from a trusted server-side source (platform lookup, host, session). */
export type ShopId = string & { readonly [shopIdBrand]: true };

const uuidSchema = z.uuid();

export function isUuid(value: unknown): value is string {
  return uuidSchema.safeParse(value).success;
}

/**
 * Brands a value as ShopId. Only call it with ids that came from the database
 * or from a validated session — never with a value sent by the browser.
 */
export function toShopId(value: string): ShopId {
  if (!isUuid(value)) {
    throw new Error("Invalid shop id");
  }
  return value as ShopId;
}
