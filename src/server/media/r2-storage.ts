import "server-only";

import { DeleteObjectCommand, GetObjectCommand, NoSuchKey, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

import { publicObjectUrl, type R2MediaConfig } from "./config";
import { isObjectKey } from "./keys";
import { PRIVATE_CACHE_CONTROL, PUBLIC_CACHE_CONTROL, WEBP, type Bucket, type ObjectStorage } from "./storage";

/** Only what this driver sends; tests replace it to inspect the commands offline. */
export type S3Sender = Pick<S3Client, "send">;

/**
 * Cloudflare R2 through the S3 API (MIDIA.md §5). The token must be restricted
 * to the two buckets of the environment. Real proof against R2: pending.
 */
export function createR2Client(config: R2MediaConfig): S3Client {
  return new S3Client({
    region: "auto",
    endpoint: config.endpoint,
    credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey },
    // Checksums only when an operation requires them (R2 compatibility).
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
  });
}

export function createR2Storage(config: R2MediaConfig, client: S3Client = createR2Client(config), sender: S3Sender = client): ObjectStorage {
  const bucketName = (bucket: Bucket) => (bucket === "private" ? config.privateBucket : config.publicBucket);
  const checked = (key: string) => {
    if (!isObjectKey(key)) throw new Error("Invalid object key");
    return key;
  };

  return {
    async put(bucket, key, bytes) {
      await sender.send(
        new PutObjectCommand({
          Bucket: bucketName(bucket),
          Key: checked(key),
          Body: bytes,
          ContentType: WEBP,
          CacheControl: bucket === "public" ? PUBLIC_CACHE_CONTROL : PRIVATE_CACHE_CONTROL,
        }),
      );
    },

    async get(bucket, key) {
      try {
        const output = await sender.send(new GetObjectCommand({ Bucket: bucketName(bucket), Key: checked(key) }));
        return output.Body ? await output.Body.transformToByteArray() : null;
      } catch (error) {
        if (error instanceof NoSuchKey || (error instanceof Error && error.name === "NoSuchKey")) return null;
        throw error;
      }
    },

    async delete(bucket, key) {
      // S3/R2 DeleteObject is idempotent: a missing key is a success.
      await sender.send(new DeleteObjectCommand({ Bucket: bucketName(bucket), Key: checked(key) }));
    },

    async signPrivateUrl({ key, now }) {
      const command = new GetObjectCommand({ Bucket: config.privateBucket, Key: checked(key), ResponseCacheControl: PRIVATE_CACHE_CONTROL });
      const url = await getSignedUrl(client, command, { expiresIn: config.signedUrlSeconds, signingDate: now });
      return { url, expiresAt: new Date(now.getTime() + config.signedUrlSeconds * 1000) };
    },

    publicUrl(key) {
      return publicObjectUrl(config, checked(key));
    },
  };
}
