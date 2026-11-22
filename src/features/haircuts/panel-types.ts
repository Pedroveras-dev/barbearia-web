import type { PanelPhotoStatus, PhotoKind } from "@/server/media/contract";

import type { FieldErrors } from "./panel-contracts";

/** Result of every panel action (project rule), with per-field messages when a form value is invalid. */
export type PanelActionResult<T = { message: string }> =
  | { ok: true; data: T }
  | { ok: false; error: { code: string; message: string; fields?: FieldErrors } }
  | null;

/** One photo slot as the panel page shows it (dates already formatted; never an object key). */
export type SlotView = {
  kind: PhotoKind;
  label: string;
  status: PanelPhotoStatus | "empty" | "unknown";
  mediaId: string | null;
  alt: string | null;
  preview: { type: "demo"; asset: string } | { type: "signed"; url: string } | null;
  width: number | null;
  height: number | null;
  consent: { reference: string; registeredAt: string; registeredBy: string } | null;
};

/** One haircut of the panel form (what the client needs; no shop or timestamps beyond display). */
export type PanelHaircutView = {
  id: string;
  slug: string;
  name: string;
  description: string;
  categoryLabel: string;
  status: "draft" | "published";
  position: number;
  revision: number;
};
