import { randomBytes } from "node:crypto";
import { crc32, deflateSync } from "node:zlib";

import sharp from "sharp";

/**
 * Fictitious test images generated at runtime (solid colors, gradients,
 * noise). Never real photos of people.
 */

const RED = { r: 200, g: 40, b: 40 };

export async function solid(width: number, height: number, format: "png" | "jpeg" | "webp" = "png"): Promise<Buffer> {
  return sharp({ create: { width, height, channels: 3, background: RED } })[format]().toBuffer();
}

/** Horizontal gradient: lets a test tell rotated output from the original. */
export async function gradient(width: number, height: number, format: "png" | "jpeg" = "jpeg"): Promise<Buffer> {
  const raw = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const offset = (y * width + x) * 3;
      raw[offset] = Math.round((x / width) * 255);
      raw[offset + 1] = Math.round((y / height) * 255);
      raw[offset + 2] = 90;
    }
  }
  return sharp(raw, { raw: { width, height, channels: 3 } })[format]().toBuffer();
}

/** Random noise JPEG: entropy spread over the whole file, so truncation hits pixel data. */
export async function noiseJpeg(width: number, height: number): Promise<Buffer> {
  return sharp(randomBytes(width * height * 3), { raw: { width, height, channels: 3 } }).jpeg({ quality: 90 }).toBuffer();
}

/** JPEG with orientation 6 (rotate 90° clockwise), GPS EXIF, an ICC profile and XMP. */
export async function jpegWithMetadata(width: number, height: number): Promise<Buffer> {
  const base = await gradient(width, height, "jpeg");
  return sharp(base)
    .withExif({
      IFD0: { Make: "CameraFicticia", Software: "teste" },
      IFD3: { GPSLatitudeRef: "S", GPSLatitude: "3/1 43/1 0/1", GPSLongitudeRef: "W", GPSLongitude: "38/1 31/1 0/1" },
    })
    .withMetadata({ orientation: 6 })
    .withIccProfile("p3")
    .withXmp('<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"/></x:xmpmeta>')
    .jpeg()
    .toBuffer();
}

export async function transparentPng(width: number, height: number): Promise<Buffer> {
  return sharp({ create: { width, height, channels: 4, background: { r: 10, g: 120, b: 60, alpha: 0.4 } } })
    .png()
    .toBuffer();
}

export async function animatedWebp(width: number, height: number): Promise<Buffer> {
  const frame = (r: number) => sharp({ create: { width, height, channels: 3, background: { r, g: 0, b: 0 } } }).png().toBuffer();
  return sharp([await frame(10), await frame(200)], { join: { animated: true } }).webp().toBuffer();
}

export async function animatedGif(width: number, height: number): Promise<Buffer> {
  const frame = (g: number) => sharp({ create: { width, height, channels: 3, background: { r: 0, g, b: 0 } } }).png().toBuffer();
  return sharp([await frame(10), await frame(200)], { join: { animated: true } }).gif().toBuffer();
}

export async function other(format: "gif" | "tiff" | "avif", width = 400, height = 400): Promise<Buffer> {
  return sharp({ create: { width, height, channels: 3, background: RED } })[format]().toBuffer();
}

export const svg = (width = 400, height = 400) =>
  Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="red"/></svg>`);

/** HTML saved with a .jpg name and an image/jpeg type: the content decides, never the name. */
export const htmlAsJpeg = () => Buffer.from("<!doctype html><html><body><script>alert(1)</script></body></html>");

function pngChunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body) >>> 0);
  return Buffer.concat([length, body, crc]);
}

/**
 * Decompression bomb: a valid grayscale PNG of `width × height` zero pixels.
 * A few hundred KB on disk, `width × height` bytes once decoded.
 */
export function grayscalePngBomb(width: number, height: number): Buffer {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // bit depth
  header[9] = 0; // grayscale
  const rows = Buffer.alloc((width + 1) * height); // filter byte 0 + zero pixels per row
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk("IHDR", header),
    pngChunk("IDAT", deflateSync(rows, { level: 9 })),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}
