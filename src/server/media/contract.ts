/**
 * T10 media contract (owner: integration). Shared by the storage/consent side
 * (server/media/*, server/db/tenant-media.ts) and the editorial panel
 * (features/haircuts panel, features/branding logo). Product decisions (Jp,
 * 22/11/2026, A06): only the owner uploads, registers and revokes; EVERY
 * uploaded photo needs an active consent before a public copy exists; the
 * consent stores who registered it, when, the fixed scope and a short
 * reference to the term (never the client's name or phone); revoking removes
 * the photo from the showcase and deletes the PUBLIC copy only — the private
 * master stays until the owner deletes the photo. Flows: docs/claude/MIDIA.md.
 */
import type { AuthSession, Result } from "@/server/auth/types";
import type { ShopId } from "@/server/db/shop-id";

export type PhotoKind = "cover" | "before" | "after";

/** Upload and image limits (technical decision D-T35; ajustable after the pilot). */
export const MEDIA_LIMITS = {
  /** Below the 10 MB the Next proxy buffers (it truncates silently above it). */
  maxUploadBytes: 8 * 1024 * 1024,
  /** Decoded pixels (width × height) accepted before any processing: stops decompression bombs. */
  maxInputPixels: 40_000_000,
  maxInputSide: 8000,
  /** Formats identified from the DECODED content, never from the name or the declared type. */
  acceptedFormats: ["jpeg", "png", "webp"] as const,
  photo: { minSide: 320, masterMaxSide: 2400, publicMaxSide: 1600 },
  logo: { minSide: 64, maxSide: 512 },
  altMax: 200,
  referenceMax: 120,
  revokeReasonMax: 200,
} as const;

export type MediaErrorCode =
  | "forbidden" // not an active owner of this shop (re-read inside the transaction)
  | "not_found" // missing, deleted or of another shop (indistinguishable)
  | "invalid_input" // form values (alt, reference, reason, kind, confirmation)
  | "invalid_image" // not a decodable JPEG/PNG/WebP, animated, truncated, too small or too large in pixels
  | "too_large" // more bytes than maxUploadBytes
  | "slot_taken" // the haircut already has an uploaded photo of this kind
  | "consent_required" // publishing without an active consent
  | "already_published" // publishing twice
  | "not_published" // unpublishing what is not public
  | "storage_unconfigured" // MEDIA_STORAGE not set: uploads are refused, nothing is stored
  | "storage_unavailable"; // the object store failed; nothing became public

export type MediaResult<T> = Result<T, MediaErrorCode>;

/** Panel status of one photo slot, derived on the server. */
export type PanelPhotoStatus =
  | "demo" // T09 demonstration illustration (public with its haircut)
  | "needs_consent" // uploaded, no active consent: never public
  | "authorized" // active consent, no public copy yet
  | "published"; // public copy exists (and the consent is active)

/** One photo slot as the owner sees it in the panel. Never contains object keys. */
export type PanelPhoto = {
  kind: PhotoKind;
  alt: string;
  status: PanelPhotoStatus;
  /** Only for uploads. */
  mediaId: string | null;
  /** Demo: the demo asset key ("demo:<name>"). Upload: a signed private URL of the master, issued after authorization. */
  preview: { type: "demo"; asset: string } | { type: "signed"; url: string; expiresAt: Date } | null;
  /** Only when published. */
  publicUrl: string | null;
  /** Active consent (who registered it is the username, for display). */
  consent: { reference: string; registeredAt: Date; registeredBy: string } | null;
  width: number | null;
  height: number | null;
};

/** Public source of a showcase photo, as the catalog reads it (T09 mapping extended in T10). */
export type PublicPhotoSource = { type: "demo"; asset: string } | { type: "media"; url: string; width: number; height: number };

/**
 * Service surface implemented in src/server/media/service.ts (storage agent)
 * and called by the panel actions (editorial agent). Every function:
 * - takes the validated session (shop and actor come ONLY from it);
 * - re-checks inside one transaction, with the shop row locked, that the actor
 *   is still an active owner (withStaffLock(actor, "catalog.manage"));
 * - treats an id of another shop exactly like a missing one ("not_found");
 * - uses `now` from the server clock and appends an audit entry with
 *   target_ref "foto:<mediaId>" / "logo:<mediaId>" (no personal data).
 */
export interface MediaService {
  /** Validates, reprocesses (EXIF orientation applied, metadata removed, WebP) and stores the private master; attaches it to the slot. Never public. */
  uploadHaircutPhoto(actor: AuthSession, input: { haircutId: string; kind: PhotoKind; alt: string; bytes: Uint8Array }, now: Date): Promise<MediaResult<{ mediaId: string }>>;
  /** Owner declares the authorization (scope "showcase", reference to the term). One active consent per photo. */
  registerPhotoConsent(actor: AuthSession, input: { mediaId: string; reference: string; confirmed: boolean }, now: Date): Promise<MediaResult<void>>;
  /** Unpublishes (if public), revokes, and deletes the public copy. The private master stays. */
  revokePhotoConsent(actor: AuthSession, input: { mediaId: string; reason: string }, now: Date): Promise<MediaResult<void>>;
  /** Requires an active consent; creates a NEW reprocessed public copy under a new random key. */
  publishPhoto(actor: AuthSession, input: { mediaId: string }, now: Date): Promise<MediaResult<{ publicUrl: string }>>;
  /** Removes it from the showcase and deletes the public copy; consent and master stay. */
  unpublishPhoto(actor: AuthSession, input: { mediaId: string }, now: Date): Promise<MediaResult<void>>;
  /** Deletes public copy and private master, frees the slot; consent history and audit stay. */
  deletePhoto(actor: AuthSession, input: { mediaId: string }, now: Date): Promise<MediaResult<void>>;
  /** Slots of one haircut of the actor's shop, with signed preview URLs (owner only). */
  loadPanelPhotos(actor: AuthSession, haircutId: string, now: Date): Promise<MediaResult<PanelPhoto[]>>;
  /** Shop logo (public by nature, no consent): replaces the current one atomically. */
  uploadLogo(actor: AuthSession, input: { bytes: Uint8Array }, now: Date): Promise<MediaResult<{ publicUrl: string }>>;
  removeLogo(actor: AuthSession, now: Date): Promise<MediaResult<void>>;
}

/** Public reads (no session): used by the header and the catalog of the host's shop. */
export interface MediaPublicReads {
  getLogo(shopId: ShopId): Promise<{ url: string; width: number; height: number } | null>;
}

/** pt-BR messages shown in the panel (no internal detail). */
export const MEDIA_MESSAGES: Record<MediaErrorCode, string> = {
  forbidden: "Somente o dono da barbearia pode gerenciar fotos.",
  not_found: "Foto ou corte não encontrado. Recarregue a página.",
  invalid_input: "Confira os campos destacados e tente de novo.",
  invalid_image: "Não foi possível usar esta imagem. Envie uma foto JPEG, PNG ou WebP, sem animação, com pelo menos 320 px no menor lado.",
  too_large: "A imagem passa de 8 MB. Reduza o tamanho e tente de novo.",
  slot_taken: "Este corte já tem uma foto deste tipo. Exclua a atual antes de enviar outra.",
  consent_required: "Registre a autorização do cliente antes de publicar esta foto.",
  already_published: "Esta foto já está publicada.",
  not_published: "Esta foto não está publicada.",
  storage_unconfigured: "O armazenamento de fotos não está configurado neste ambiente. Nada foi enviado.",
  storage_unavailable: "Não foi possível salvar a imagem agora. Nada foi publicado; tente de novo.",
};
