import "server-only";

import type { MediaPublicReads, MediaService } from "./contract";
import { createMediaPublicReads, createMediaService } from "./service";
import { getMediaStorage } from "./storage";

export * from "./contract";

/**
 * T10 media (docs/claude/MIDIA.md). Storage comes from the environment and is
 * resolved on each call: MEDIA_STORAGE unset → mutations answer
 * "storage_unconfigured" and public reads show no uploaded media.
 */
export const mediaService: MediaService = createMediaService({ storage: getMediaStorage });

export const mediaPublicReads: MediaPublicReads = createMediaPublicReads();
