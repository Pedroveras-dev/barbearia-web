import "server-only";

import sharp, { type Sharp } from "sharp";

import { MEDIA_LIMITS } from "./contract";
import { fitInside } from "./dimensions";

export { fitInside };

/**
 * Validation and reprocessing of uploads (MIDIA.md §2). The uploaded bytes are
 * never stored: they are decoded, oriented, resized, converted to sRGB and
 * written again as WebP with no metadata (EXIF/GPS, ICC, XMP, IPTC).
 * The format comes from the decoded content, never from a name or a type.
 */
export type ImagePurpose = "photo" | "logo";
export type ProcessedImage = { bytes: Uint8Array; width: number; height: number };
export type ProcessResult = { ok: true; image: ProcessedImage } | { ok: false; code: "too_large" | "invalid_image" };

const INVALID = { ok: false, code: "invalid_image" } as const;
const INPUT = { failOn: "warning", limitInputPixels: MEDIA_LIMITS.maxInputPixels, sequentialRead: true } as const;

type Accepted = (typeof MEDIA_LIMITS.acceptedFormats)[number];

/**
 * Signature check BEFORE any decoder sees the bytes, so SVG/HTML/HEIF/TIFF/GIF
 * parsers are never reached with untrusted input. The decoded format must agree.
 */
function sniff(bytes: Uint8Array): Accepted | null {
  const at = (offset: number, ...values: number[]) => values.every((value, index) => bytes[offset + index] === value);
  if (at(0, 0xff, 0xd8, 0xff)) return "jpeg";
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "png";
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return "webp";
  return null;
}

async function encode(pipeline: Sharp, size: { width: number; height: number }, purpose: ImagePurpose): Promise<ProcessedImage> {
  const { data, info } = await pipeline
    .resize({ width: size.width, height: size.height, fit: "fill" })
    .toColorspace("srgb")
    .webp(purpose === "logo" ? { quality: 90, alphaQuality: 100 } : { quality: 82 })
    .toBuffer({ resolveWithObject: true });
  return { bytes: new Uint8Array(data), width: info.width, height: info.height };
}

export async function processUpload(bytes: Uint8Array, purpose: ImagePurpose): Promise<ProcessResult> {
  if (bytes.length > MEDIA_LIMITS.maxUploadBytes) return { ok: false, code: "too_large" };
  const sniffed = sniff(bytes);
  if (bytes.length === 0 || sniffed === null) return INVALID;
  const limits = purpose === "photo" ? { min: MEDIA_LIMITS.photo.minSide, max: MEDIA_LIMITS.photo.masterMaxSide } : { min: MEDIA_LIMITS.logo.minSide, max: MEDIA_LIMITS.logo.maxSide };
  try {
    const meta = await sharp(bytes, INPUT).metadata();
    if (meta.format !== sniffed || (meta.pages ?? 1) > 1) return INVALID;
    const { width, height } = meta.autoOrient ?? meta;
    if (!width || !height) return INVALID;
    if (width * height > MEDIA_LIMITS.maxInputPixels || Math.max(width, height) > MEDIA_LIMITS.maxInputSide) return INVALID;
    if (Math.min(width, height) < limits.min) return INVALID;
    const pipeline = sharp(bytes, INPUT).rotate();
    return { ok: true, image: await encode(pipeline, fitInside(width, height, limits.max), purpose) };
  } catch {
    // Truncated, corrupt, over the pixel limit, or refused by the decoder.
    return INVALID;
  }
}

/** Public copy of a photo, always derived from the private master (never from the upload). */
export async function derivePublicCopy(master: Uint8Array): Promise<ProcessedImage> {
  const meta = await sharp(master, INPUT).metadata();
  if (meta.format !== "webp" || !meta.width || !meta.height) throw new Error("Unexpected master image");
  return encode(sharp(master, INPUT), fitInside(meta.width, meta.height, MEDIA_LIMITS.photo.publicMaxSide), "photo");
}
