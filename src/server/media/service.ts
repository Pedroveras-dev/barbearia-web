import "server-only";

import { tenantDb } from "@/server/db/tenant";
import { publicRead } from "@/server/protection/public-reads";
import type { ShopId } from "@/server/db/shop-id";

import type { MediaPublicReads, MediaService } from "./contract";
import { showcaseUrl } from "./public-url";
import { consentOperations } from "./service-consent";
import { logoOperations } from "./service-logo";
import { panelOperations } from "./service-panel";
import { photoOperations } from "./service-photos";
import type { MediaDeps } from "./service-shared";

export type { MediaDeps } from "./service-shared";

/** MediaService over the given storage (environment in production, temporary store in tests). */
export function createMediaService(deps: MediaDeps): MediaService {
  return { ...photoOperations(deps), ...consentOperations(deps), ...logoOperations(deps), ...panelOperations(deps) };
}

/** Public reads of the host's shop: without storage configured, no logo. */
export function createMediaPublicReads(): MediaPublicReads {
  return {
    async getLogo(shopId: ShopId) {
      // Public read (header of every page): the shop's own slots on the public pool (audit plan C1.3).
      const logo = await publicRead(shopId, (db) => tenantDb(shopId, db).media.activeLogo());
      const url = logo ? showcaseUrl(logo.publicKey) : null;
      return logo && url ? { url, width: logo.width, height: logo.height } : null;
    },
  };
}
