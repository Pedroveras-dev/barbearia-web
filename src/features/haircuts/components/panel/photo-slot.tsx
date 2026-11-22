"use client";

import Image from "next/image";

import { findDemoAsset, DEMO_ASSET_SIZE } from "../../demo-assets/registry";
import { photoSlotAction } from "../../photo-actions";
import type { SlotView } from "../../panel-types";
import { ActionMessage } from "./panel-parts";
import { ConsentForm, DeletePhotoForm, PublishForm, RevokeForm, UnpublishForm, UploadForm } from "./photo-slot-forms";
import { StatusLabel } from "./status-label";
import { usePanelForm } from "./use-panel-form";

/**
 * One photo slot (Capa, Antes or Depois). Every form of the slot posts to the
 * same action, so a single message region survives the forms changing after
 * each step: send → authorize → publish (and back: unpublish, revoke, delete).
 * Only the actions valid for the current state are offered; the server
 * re-checks all of them.
 */
export function PhotoSlot({ slot, haircutId, haircutPublished }: { slot: SlotView; haircutId: string; haircutPublished: boolean }) {
  const form = usePanelForm(photoSlotAction);
  const mediaId = slot.mediaId;
  const headingId = `foto-${slot.kind}`;

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-4 rounded-card border border-border bg-surface p-5">
      <div className="flex flex-col gap-1">
        <h3 id={headingId} className="text-lead font-semibold">
          {slot.label}
        </h3>
        <StatusLabel status={slot.status} />
      </div>

      <Preview slot={slot} />
      {slot.alt ? <p className="text-sm text-muted">Texto alternativo: {slot.alt}</p> : null}
      {slot.consent ? (
        <p className="text-sm">
          Autorização: <strong>{slot.consent.reference}</strong>, registrada em {slot.consent.registeredAt} por {slot.consent.registeredBy}.
        </p>
      ) : null}

      <ActionMessage state={form.state} />

      {slot.status === "empty" || slot.status === "demo" ? <UploadForm form={form} haircutId={haircutId} kind={slot.kind} replacingDemo={slot.status === "demo"} /> : null}
      {slot.status === "needs_consent" && mediaId ? <ConsentForm form={form} mediaId={mediaId} /> : null}
      {slot.status === "authorized" && mediaId ? <PublishForm form={form} mediaId={mediaId} haircutPublished={haircutPublished} /> : null}
      {slot.status === "published" && mediaId ? <UnpublishForm form={form} mediaId={mediaId} /> : null}
      {(slot.status === "authorized" || slot.status === "published") && mediaId ? <RevokeForm form={form} mediaId={mediaId} published={slot.status === "published"} /> : null}
      {slot.status !== "empty" && slot.status !== "demo" && slot.status !== "unknown" && mediaId ? <DeletePhotoForm form={form} mediaId={mediaId} /> : null}
    </section>
  );
}

function Preview({ slot }: { slot: SlotView }) {
  const preview = slot.preview;
  const frame = "h-auto w-full max-w-sm rounded-ui border border-border bg-background";
  if (preview?.type === "demo") {
    const asset = findDemoAsset(preview.asset);
    if (!asset) return null;
    return (
      <figure className="flex flex-col gap-1.5">
        <Image src={asset} alt={slot.alt ?? ""} width={DEMO_ASSET_SIZE.width} height={DEMO_ASSET_SIZE.height} className={frame} />
        <figcaption className="text-sm text-muted">Imagem de demonstração</figcaption>
      </figure>
    );
  }
  if (preview?.type === "signed") {
    // Short-lived signed URL of the private original; unoptimized so no copy is cached by the Next image optimizer.
    return <Image src={preview.url} alt={slot.alt ?? "Prévia da foto enviada"} width={slot.width ?? 400} height={slot.height ?? 300} unoptimized className={frame} />;
  }
  if (slot.mediaId) return <p className="text-sm text-muted">Prévia indisponível no momento. Recarregue a página para tentar de novo.</p>;
  return null;
}
