import type { ShopId } from "@/server/db/shop-id";

import type { Role } from "./permissions";

/** Authenticated user, read fresh from the database on every request. */
export type AuthSession = {
  sessionId: string;
  userId: string;
  shopId: ShopId;
  username: string;
  role: Role;
};

export type Result<T, Code extends string> =
  | { ok: true; data: T; error?: undefined }
  | { ok: false; error: { code: Code; message: string } };

export function fail<Code extends string>(code: Code, message: string): { ok: false; error: { code: Code; message: string } } {
  return { ok: false, error: { code, message } };
}
