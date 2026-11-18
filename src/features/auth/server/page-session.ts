import "server-only";

import { notFound, redirect } from "next/navigation";

import { getCurrentShop, type HostShop } from "@/features/shops";
import type { AuthSession } from "@/server/auth/types";

import { checkRequestSession } from "./request";

/**
 * Protected pages: the proxy already answers 303/403 with a real status code;
 * this re-check next to the data is what actually authorizes rendering.
 * No activity is recorded here (rendering has no side effects; the proxy does it).
 */
export async function requirePageSession(domainSegment: string): Promise<{ shop: HostShop; session: AuthSession }> {
  const shop = await getCurrentShop(domainSegment);
  if (!shop) notFound();
  const check = await checkRequestSession(shop, { touch: false });
  if (check.status === "valid") return { shop, session: check.session };
  redirect(check.status === "ended" ? "/entrar?motivo=sessao-expirada" : "/entrar");
}
