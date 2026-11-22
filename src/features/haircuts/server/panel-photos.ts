import "server-only";

import type { AuthSession } from "@/server/auth/types";
import type { PanelHaircutRow } from "@/server/db/tenant-haircut-admin";
import { MEDIA_MESSAGES, mediaService, type PanelPhoto, type PhotoKind } from "@/server/media";

import type { PanelHaircutView, SlotView } from "../panel-types";

const SLOTS: { kind: PhotoKind; label: string }[] = [
  { kind: "cover", label: "Capa" },
  { kind: "before", label: "Antes" },
  { kind: "after", label: "Depois" },
];

const formatDate = (date: Date) =>
  date.toLocaleString("pt-BR", { timeZone: "America/Fortaleza", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

export function toPanelHaircutView(row: PanelHaircutRow): PanelHaircutView {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    description: row.description ?? "",
    categoryLabel: row.categoryLabel ?? "",
    status: row.status,
    position: row.position,
    revision: row.revision,
  };
}

/**
 * The three slots of one haircut (Capa, Antes, Depois) from the media
 * service (signed previews, consent). If the service cannot answer, the slots
 * fall back to the haircut's own summary, with the reason for the owner.
 */
export async function loadSlotViews(actor: AuthSession, haircut: PanelHaircutRow, now: Date): Promise<{ slots: SlotView[]; problem: string | null }> {
  const result = await mediaService.loadPanelPhotos(actor, haircut.id, now).catch(() => null);
  if (result?.ok) {
    return { slots: SLOTS.map(({ kind, label }) => fromPanelPhoto(kind, label, result.data.find((photo) => photo.kind === kind))), problem: null };
  }
  const problem = result ? MEDIA_MESSAGES[result.error.code] : MEDIA_MESSAGES.storage_unavailable;
  const slots = SLOTS.map(({ kind, label }): SlotView => {
    const summary = haircut.slots.find((slot) => slot.kind === kind);
    const status = !summary ? "empty" : summary.source === "demo" ? "demo" : "unknown";
    const preview = summary?.demoAsset ? { type: "demo" as const, asset: summary.demoAsset } : null;
    return { kind, label, status, mediaId: null, alt: null, preview, width: null, height: null, consent: null };
  });
  return { slots, problem };
}

function fromPanelPhoto(kind: PhotoKind, label: string, photo: PanelPhoto | undefined): SlotView {
  if (!photo) return { kind, label, status: "empty", mediaId: null, alt: null, preview: null, width: null, height: null, consent: null };
  const preview = photo.preview === null ? null : photo.preview.type === "demo" ? { type: "demo" as const, asset: photo.preview.asset } : { type: "signed" as const, url: photo.preview.url };
  return {
    kind,
    label,
    status: photo.status,
    mediaId: photo.mediaId,
    alt: photo.alt,
    preview,
    width: photo.width,
    height: photo.height,
    consent: photo.consent
      ? { reference: photo.consent.reference, registeredAt: formatDate(photo.consent.registeredAt), registeredBy: photo.consent.registeredBy }
      : null,
  };
}
