import { randomBytes } from "node:crypto";

import { setPasswordWithToken } from "@/server/auth/password-tokens";
import { checkSession } from "@/server/auth/sessions";
import { login } from "@/server/auth/login";
import type { AuthSession } from "@/server/auth/types";
import type { ShopId } from "@/server/db/shop-id";
import { onboardShop } from "@/server/platform/onboarding";

export const T0 = new Date("2026-11-17T12:00:00.000Z");
export const minutes = (n: number, from: Date = T0) => new Date(from.getTime() + n * 60_000);

/** Random test password generated at runtime: no credential literal is committed. */
export function testPassword(): string {
  return `${randomBytes(12).toString("base64url")} ${randomBytes(6).toString("hex")}`;
}

export type TestShop = { id: ShopId; slug: string; owner: string; ownerPassword: string };

export async function shopWithOwner(slug: string, owner = "dono", now = T0): Promise<TestShop> {
  const onboarded = await onboardShop({ slug, name: `Barbearia ${slug} (fictícia)`, ownerUsername: owner, operator: "teste" }, now);
  if (!onboarded.ok) throw new Error(onboarded.error.message);
  const ownerPassword = testPassword();
  const set = await setPasswordWithToken({ shopId: onboarded.data.shop.id, shopSlug: slug, token: onboarded.data.token, newPassword: ownerPassword, now });
  if (!set.ok) throw new Error(set.error.message);
  return { id: onboarded.data.shop.id, slug, owner, ownerPassword };
}

/** Logs in and returns the cookie token plus the validated session. */
export async function signIn(shopId: ShopId, username: string, password: string, now = T0): Promise<{ token: string; session: AuthSession }> {
  const result = await login({ shopId, username, password, now });
  if (!result.ok) throw new Error(result.error.code);
  if (!("token" in result.data)) throw new Error("second factor required");
  const check = await checkSession(result.data.token, shopId, now, { touch: false });
  if (check.status !== "valid") throw new Error(check.status);
  return { token: result.data.token, session: check.session };
}
