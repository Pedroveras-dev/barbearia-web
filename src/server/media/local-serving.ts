import "server-only";

import { getMediaConfig } from "./config";
import { isLowerUuid, isPublicKeyOf, privateMasterKey } from "./keys";
import { createLocalStorage } from "./local-storage";
import { verifyLocal } from "./local-signature";
import { PRIVATE_CACHE_CONTROL, PUBLIC_CACHE_CONTROL, WEBP } from "./storage";

/**
 * Responses of the two LOCAL-driver routes (development and tests). With any
 * other driver, or none, both answer 404. The shop always comes from the
 * validated Host (never from the path or the query).
 */
const NOSNIFF = { "x-content-type-options": "nosniff" };

export function mediaNotFound(): Response {
  return new Response("Não encontrado", { status: 404, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store", ...NOSNIFF } });
}

function localConfig() {
  const config = getMediaConfig();
  return config?.driver === "local" ? config : null;
}

function image(bytes: Uint8Array, cacheControl: string, extra: Record<string, string> = {}): Response {
  const body = new Uint8Array(bytes);
  return new Response(body, { status: 200, headers: { "content-type": WEBP, "cache-control": cacheControl, "content-length": String(body.length), ...NOSNIFF, ...extra } });
}

/** GET /midia/<key>: only public keys of the host's shop ("shops/<id>/vitrine|logo/<32 hex>.webp"). */
export async function servePublicObject(input: { shopId: string; segments: readonly string[] }): Promise<Response> {
  const config = localConfig();
  if (!config) return mediaNotFound();
  const key = input.segments.join("/");
  if (!isPublicKeyOf(input.shopId, key)) return mediaNotFound();
  const bytes = await createLocalStorage(config).get("public", key);
  return bytes ? image(bytes, PUBLIC_CACHE_CONTROL) : mediaNotFound();
}

/**
 * GET /api/painel/midia/<mediaId>?exp&sig: the private master, authorized by
 * the signature alone (like an R2 presigned URL). The signed shop is the
 * host's shop, so a URL of A presented on B's host fails. Expired, tampered,
 * deleted or foreign → 404.
 */
export async function servePrivateObject(input: { shopId: string; mediaId: string; exp: string | null; sig: string | null; now: Date }): Promise<Response> {
  const config = localConfig();
  if (!config || !isLowerUuid(input.shopId) || !isLowerUuid(input.mediaId)) return mediaNotFound();
  const key = privateMasterKey(input.shopId, input.mediaId);
  if (!verifyLocal({ secret: config.signingSecret, shopId: input.shopId, key, exp: input.exp, sig: input.sig, now: input.now })) return mediaNotFound();
  const bytes = await createLocalStorage(config).get("private", key);
  return bytes ? image(bytes, PRIVATE_CACHE_CONTROL, { "referrer-policy": "no-referrer" }) : mediaNotFound();
}
