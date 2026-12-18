import "server-only";

import { cookies } from "next/headers";

import { getAuthConfig } from "@/server/auth/config";
import { CUSTOMER_SESSION_DAYS, findCustomerSession, type CustomerSession } from "@/server/customer-auth/accounts";
import type { HostShop } from "@/server/tenant/resolve";

/**
 * Host-only cookie of the customer account, separate from the staff one: a
 * barber and a customer can be signed in on the same phone without mixing.
 * `__Host-` in HTTPS (Secure, Path=/, no Domain): never sent to another shop.
 */
function cookieName(): string {
  return getAuthConfig().cookieSecure ? "__Host-bw_cliente" : "bw_cliente";
}

export async function readCustomerToken(): Promise<string | undefined> {
  return (await cookies()).get(cookieName())?.value;
}

export async function writeCustomerCookie(token: string | null): Promise<void> {
  const secure = getAuthConfig().cookieSecure;
  (await cookies()).set(cookieName(), token ?? "", { httpOnly: true, secure, sameSite: "lax", path: "/", maxAge: token ? CUSTOMER_SESSION_DAYS * 86_400 : 0 });
}

/** The signed-in customer of the shop of the Host header, or null. */
export async function getCustomer(shop: HostShop, now = new Date()): Promise<CustomerSession | null> {
  return findCustomerSession(shop.id, await readCustomerToken(), now);
}
