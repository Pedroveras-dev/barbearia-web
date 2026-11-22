import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import { describe, expect, it } from "vitest";

import { parseMediaConfig, type R2MediaConfig } from "@/server/media/config";
import { createR2Client, createR2Storage, type S3Sender } from "@/server/media/r2-storage";

// Offline: commands are captured by a fake sender and the presigned URL is
// computed locally with fictitious credentials. Real proof against R2 is pending.
const config = parseMediaConfig({
  MEDIA_STORAGE: "r2",
  R2_ACCOUNT_ID: "0123456789abcdef0123456789abcdef",
  R2_ACCESS_KEY_ID: "ficticio",
  R2_SECRET_ACCESS_KEY: "ficticio-segredo",
  R2_PRIVATE_BUCKET: "privado-teste",
  R2_PUBLIC_BUCKET: "publico-teste",
  R2_PUBLIC_BASE_URL: "https://midia.example.test",
}) as R2MediaConfig;

const SHOP = "11111111-1111-4111-8111-111111111111";
const MEDIA = "33333333-3333-4333-8333-333333333333";
const privateKey = `shops/${SHOP}/originais/${MEDIA}.webp`;
const publicKey = `shops/${SHOP}/vitrine/${"a".repeat(32)}.webp`;

function capture() {
  const sent: unknown[] = [];
  const sender: S3Sender = { send: (async (command: unknown) => { sent.push(command); return {}; }) as S3Sender["send"] };
  return { sent, storage: createR2Storage(config, createR2Client(config), sender) };
}

describe("R2 storage driver (offline)", () => {
  it("separates buckets and sets type and cache headers", async () => {
    const { sent, storage } = capture();
    await storage.put("private", privateKey, new Uint8Array([1]));
    await storage.put("public", publicKey, new Uint8Array([2]));
    await storage.delete("public", publicKey);
    const [priv, pub, del] = sent;
    expect(priv).toBeInstanceOf(PutObjectCommand);
    expect((priv as PutObjectCommand).input).toMatchObject({ Bucket: "privado-teste", Key: privateKey, ContentType: "image/webp", CacheControl: "private, no-store" });
    expect((pub as PutObjectCommand).input).toMatchObject({ Bucket: "publico-teste", Key: publicKey, ContentType: "image/webp", CacheControl: "public, max-age=600" });
    expect(del).toBeInstanceOf(DeleteObjectCommand);
    expect((del as DeleteObjectCommand).input).toMatchObject({ Bucket: "publico-teste", Key: publicKey });
    expect(storage.publicUrl(publicKey)).toBe(`https://midia.example.test/${publicKey}`);
  });

  it("refuses keys it did not generate", async () => {
    const { sent, storage } = capture();
    await expect(storage.put("public", "../segredo.webp", new Uint8Array([1]))).rejects.toThrow();
    await expect(storage.get("private", `shops/${SHOP}/originais/x.webp`)).rejects.toThrow();
    expect(sent).toEqual([]);
  });

  it("missing object reads as null", async () => {
    const sender: S3Sender = { send: (async () => { throw Object.assign(new Error("missing"), { name: "NoSuchKey" }); }) as S3Sender["send"] };
    const storage = createR2Storage(config, createR2Client(config), sender);
    expect(await storage.get("private", privateKey)).toBeNull();
    expect(new GetObjectCommand({ Bucket: "x", Key: "y" })).toBeInstanceOf(GetObjectCommand);
  });

  it("presigns a short-lived GET on the PRIVATE bucket with private, no-store", async () => {
    const { storage } = capture();
    const now = new Date("2026-11-22T12:00:00.000Z");
    const signed = await storage.signPrivateUrl({ shopId: SHOP, mediaId: MEDIA, key: privateKey, now });
    const url = new URL(signed.url);
    expect(url.host).toBe("privado-teste.0123456789abcdef0123456789abcdef.r2.cloudflarestorage.com");
    expect(url.pathname).toBe(`/${privateKey}`);
    expect(url.searchParams.get("X-Amz-Expires")).toBe("300");
    expect(url.searchParams.get("X-Amz-Date")).toBe("20261122T120000Z");
    expect(url.searchParams.get("response-cache-control")).toBe("private, no-store");
    expect(url.searchParams.get("X-Amz-Signature")).toMatch(/^[0-9a-f]{64}$/);
    expect(signed.expiresAt.toISOString()).toBe("2026-11-22T12:05:00.000Z");
    expect(signed.url).not.toContain("ficticio-segredo");
  });
});
