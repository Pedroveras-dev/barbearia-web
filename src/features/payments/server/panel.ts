import "server-only";

import type { AuthSession } from "@/server/auth/types";
import type { Booking } from "@/server/db/schema-agenda";
import { tenantDb } from "@/server/db/tenant";
import { ensurePixCharge, type Checkout } from "@/server/payments/checkout";
import { getPaymentsConfig } from "@/server/payments/config";
import type { HostShop } from "@/server/tenant/resolve";

export type PixPanel = { configured: boolean; mode: "sandbox" | "live" | null; connectedAt: Date | null; accountMode: string | null };

/** Owner's view of the payment connection (never tokens). Null for barbers. */
export async function loadPixPanel(session: AuthSession): Promise<PixPanel | null> {
  if (session.role !== "owner") return null;
  const config = getPaymentsConfig();
  const account = await tenantDb(session.shopId).payments.activeAccount();
  return { configured: config !== null, mode: config?.PAYMENTS_MODE ?? null, connectedAt: account?.connectedAt ?? null, accountMode: account?.liveMode ?? null };
}

/** Checkout of a booking waiting for its deposit; the webhook URL is on the shop's own host. */
export function loadCheckout(shop: HostShop, booking: Booking, now: Date): Promise<Checkout> {
  const scheme = process.env.APP_ENV === "local" ? "http" : "https";
  return ensurePixCharge(shop.id, booking, `${scheme}://${shop.host}/api/webhooks/pix`, now);
}
