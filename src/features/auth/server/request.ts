import "server-only";

import { cookies, headers } from "next/headers";

import { getPlatformEnv } from "@/lib/env";
import { getAuthConfig } from "@/server/auth/config";
import { sessionCookieName, sessionCookieOptions } from "@/server/auth/cookie";
import { isSameOriginRequest } from "@/server/auth/origin";
import { CHALLENGE_MINUTES } from "@/server/auth/second-factor";
import { checkSession, type SessionCheck } from "@/server/auth/sessions";
import { getShopByHost, type HostShop } from "@/server/tenant/resolve";

/** Shop selected by the Host header of the current request (actions have no route params). */
export async function getRequestShop(): Promise<HostShop | null> {
  return getShopByHost((await headers()).get("host"), getPlatformEnv().PLATFORM_ROOT_DOMAIN);
}

export async function isSameOriginMutation(): Promise<boolean> {
  const requestHeaders = await headers();
  return isSameOriginRequest(requestHeaders.get("origin"), requestHeaders.get("host"));
}

export async function readSessionToken(): Promise<string | undefined> {
  return (await cookies()).get(sessionCookieName(getAuthConfig()))?.value;
}

export async function writeSessionCookie(token: string): Promise<void> {
  const config = getAuthConfig();
  (await cookies()).set(sessionCookieName(config), token, sessionCookieOptions(config));
}

export async function clearSessionCookie(): Promise<void> {
  const config = getAuthConfig();
  (await cookies()).set(sessionCookieName(config), "", { ...sessionCookieOptions(config), maxAge: 0 });
}

/** Login challenge of the second step: host-only, httpOnly, lives as long as the challenge (5 min). */
const challengeCookie = () => (getAuthConfig().cookieSecure ? "__Host-bw_2fa" : "bw_2fa");

export async function readChallengeCookie(): Promise<string | undefined> {
  return (await cookies()).get(challengeCookie())?.value;
}

export async function writeChallengeCookie(token: string | null): Promise<void> {
  const secure = getAuthConfig().cookieSecure;
  (await cookies()).set(challengeCookie(), token ?? "", { httpOnly: true, secure, sameSite: "strict", path: "/", maxAge: token ? CHALLENGE_MINUTES * 60 : 0 });
}

export async function checkRequestSession(shop: HostShop, options: { touch: boolean }): Promise<SessionCheck> {
  return checkSession(await readSessionToken(), shop.id, new Date(), options);
}
