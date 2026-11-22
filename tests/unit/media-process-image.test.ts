import sharp from "sharp";
import { describe, expect, it } from "vitest";

import { MEDIA_LIMITS } from "@/server/media/contract";
import { derivePublicCopy, fitInside, processUpload } from "@/server/media/process-image";

import {
  animatedGif,
  animatedWebp,
  gradient,
  grayscalePngBomb,
  htmlAsJpeg,
  jpegWithMetadata,
  noiseJpeg,
  other,
  solid,
  svg,
  transparentPng,
} from "../support/media-images";

async function expectOk(result: Awaited<ReturnType<typeof processUpload>>) {
  if (!result.ok) throw new Error(`expected ok, got ${result.code}`);
  return result.image;
}

describe("processUpload: what is accepted", () => {
  it("PNG, JPEG and WebP become WebP; size is kept below the master limit", async () => {
    for (const format of ["png", "jpeg", "webp"] as const) {
      const image = await expectOk(await processUpload(await solid(800, 600, format), "photo"));
      const meta = await sharp(image.bytes).metadata();
      expect(meta.format).toBe("webp");
      expect([meta.width, meta.height, image.width, image.height]).toEqual([800, 600, 800, 600]);
    }
  });

  it("large photos are reduced inside 2400 px (master)", async () => {
    const image = await expectOk(await processUpload(await gradient(3000, 2000), "photo"));
    expect([image.width, image.height]).toEqual([2400, 1600]);
    const meta = await sharp(image.bytes).metadata();
    expect([meta.width, meta.height]).toEqual([2400, 1600]);
  });

  it("applies the EXIF orientation and removes EXIF (GPS), ICC and XMP", async () => {
    const input = await jpegWithMetadata(800, 400);
    const before = await sharp(input).metadata();
    // Sanity: the fictitious input really carries the metadata.
    expect(before.orientation).toBe(6);
    expect(before.exif?.includes(Buffer.from("CameraFicticia"))).toBe(true);
    expect(before.icc).toBeDefined();
    expect(before.xmp).toBeDefined();

    const image = await expectOk(await processUpload(input, "photo"));
    const after = await sharp(image.bytes).metadata();
    expect([after.width, after.height]).toEqual([400, 800]);
    expect(after.orientation).toBeUndefined();
    expect(after.exif).toBeUndefined();
    expect(after.icc).toBeUndefined();
    expect(after.xmp).toBeUndefined();
    expect(after.iptc).toBeUndefined();
    expect(Buffer.from(image.bytes).includes(Buffer.from("CameraFicticia"))).toBe(false);
  });

  it("logo keeps transparency and is reduced inside 512 px", async () => {
    const image = await expectOk(await processUpload(await transparentPng(1000, 800), "logo"));
    const meta = await sharp(image.bytes).metadata();
    expect(meta.format).toBe("webp");
    expect(meta.hasAlpha).toBe(true);
    expect([image.width, image.height]).toEqual([512, 410]);
  });

  it("minimum side: 320 px for photos, 64 px for logos (after orientation)", async () => {
    expect(await processUpload(await solid(319, 600), "photo")).toEqual({ ok: false, code: "invalid_image" });
    await expectOk(await processUpload(await solid(320, 320), "photo"));
    await expectOk(await processUpload(await solid(64, 64), "logo"));
    expect(await processUpload(await solid(63, 200), "logo")).toEqual({ ok: false, code: "invalid_image" });
  });
});

describe("processUpload: what is refused", () => {
  it("too many bytes is refused before decoding", async () => {
    const bytes = new Uint8Array(MEDIA_LIMITS.maxUploadBytes + 1);
    expect(await processUpload(bytes, "photo")).toEqual({ ok: false, code: "too_large" });
    expect(await processUpload(new Uint8Array(0), "photo")).toEqual({ ok: false, code: "invalid_image" });
  });

  it("formats other than JPEG/PNG/WebP, identified from the content", async () => {
    for (const bytes of [svg(), htmlAsJpeg(), await other("gif"), await other("tiff"), await other("avif"), Buffer.from("not an image at all")]) {
      expect(await processUpload(bytes, "photo")).toEqual({ ok: false, code: "invalid_image" });
    }
  });

  it("animated images", async () => {
    expect(await processUpload(await animatedWebp(400, 400), "photo")).toEqual({ ok: false, code: "invalid_image" });
    expect(await processUpload(await animatedGif(400, 400), "photo")).toEqual({ ok: false, code: "invalid_image" });
  });

  it("truncated or corrupt JPEG", async () => {
    const full = await noiseJpeg(800, 600);
    expect(await processUpload(full.subarray(0, Math.floor(full.length / 2)), "photo")).toEqual({ ok: false, code: "invalid_image" });
    const corrupt = Buffer.from(full);
    corrupt.fill(0xff, 600, 2000);
    expect(await processUpload(corrupt, "photo")).toEqual({ ok: false, code: "invalid_image" });
  });

  it("decompression bombs: a side above 8000 px or more than 40 Mpx", async () => {
    const wide = grayscalePngBomb(9000, 9000);
    expect(wide.length).toBeLessThan(MEDIA_LIMITS.maxUploadBytes);
    expect(await processUpload(wide, "photo")).toEqual({ ok: false, code: "invalid_image" });
    const dense = grayscalePngBomb(7000, 6000); // 42 Mpx, sides below 8000
    expect(await processUpload(dense, "photo")).toEqual({ ok: false, code: "invalid_image" });
  });
});

describe("public copy", () => {
  it("is reprocessed from the master inside 1600 px, WebP, without metadata", async () => {
    const master = await expectOk(await processUpload(await jpegWithMetadata(3000, 1500), "photo"));
    expect([master.width, master.height]).toEqual([1200, 2400]);
    const copy = await derivePublicCopy(master.bytes);
    expect([copy.width, copy.height]).toEqual([800, 1600]);
    const meta = await sharp(copy.bytes).metadata();
    expect([meta.format, meta.width, meta.height]).toEqual(["webp", 800, 1600]);
    expect(meta.exif).toBeUndefined();
    expect(meta.icc).toBeUndefined();
    expect(Buffer.from(copy.bytes).equals(Buffer.from(master.bytes))).toBe(false);
  });

  it("fitInside never enlarges and keeps at least 1 px", () => {
    expect(fitInside(800, 600, 1600)).toEqual({ width: 800, height: 600 });
    expect(fitInside(2400, 1601, 1600)).toEqual({ width: 1600, height: 1067 });
    expect(fitInside(10000, 3, 1600)).toEqual({ width: 1600, height: 1 });
  });
});
