import "server-only";

import { fail } from "@/server/auth/types";

import { MEDIA_MESSAGES, type MediaPublicReads, type MediaService } from "./contract";

export * from "./contract";

// TEMPORARY stub (integration): replaced by the storage agent's implementation.
// Until then every operation answers "storage_unconfigured" and nothing is stored.
const unconfigured = async () => fail("storage_unconfigured" as const, MEDIA_MESSAGES.storage_unconfigured);

export const mediaService: MediaService = {
  uploadHaircutPhoto: unconfigured,
  registerPhotoConsent: unconfigured,
  revokePhotoConsent: unconfigured,
  publishPhoto: unconfigured,
  unpublishPhoto: unconfigured,
  deletePhoto: unconfigured,
  loadPanelPhotos: unconfigured,
  uploadLogo: unconfigured,
  removeLogo: unconfigured,
};

export const mediaPublicReads: MediaPublicReads = {
  getLogo: async () => null,
};
