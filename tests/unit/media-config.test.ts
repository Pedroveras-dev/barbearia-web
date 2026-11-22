import { describe, expect, it } from "vitest";

import { parseMediaConfig } from "@/server/media/config";

const SECRET = "f".repeat(64); // fictitious
const r2 = {
  MEDIA_STORAGE: "r2",
  R2_ACCOUNT_ID: "0123456789abcdef0123456789abcdef",
  R2_ACCESS_KEY_ID: "ficticio",
  R2_SECRET_ACCESS_KEY: "ficticio-segredo",
  R2_PRIVATE_BUCKET: "barbearia-privado-teste",
  R2_PUBLIC_BUCKET: "barbearia-publico-teste",
  R2_PUBLIC_BASE_URL: "https://midia.example.test/",
};

describe("media storage configuration", () => {
  it("unset (or empty) means unconfigured", () => {
    expect(parseMediaConfig({})).toBeNull();
    expect(parseMediaConfig({ MEDIA_STORAGE: "" })).toBeNull();
  });

  it("local: directory, secret of at least 32 chars, signed URL validity 60–900 s (default 300)", () => {
    expect(parseMediaConfig({ MEDIA_STORAGE: "local", MEDIA_LOCAL_DIR: "/tmp/x", MEDIA_LOCAL_SIGNING_SECRET: SECRET })).toEqual({
      driver: "local",
      dir: "/tmp/x",
      signingSecret: SECRET,
      signedUrlSeconds: 300,
    });
    expect(parseMediaConfig({ MEDIA_STORAGE: "local", MEDIA_LOCAL_SIGNING_SECRET: SECRET, MEDIA_SIGNED_URL_SECONDS: "60" })).toMatchObject({
      dir: ".data/media",
      signedUrlSeconds: 60,
    });
    expect(() => parseMediaConfig({ MEDIA_STORAGE: "local", MEDIA_LOCAL_SIGNING_SECRET: "curto" })).toThrow(/MEDIA_LOCAL_SIGNING_SECRET/);
    expect(() => parseMediaConfig({ MEDIA_STORAGE: "local", MEDIA_LOCAL_SIGNING_SECRET: SECRET, MEDIA_SIGNED_URL_SECONDS: "59" })).toThrow();
    expect(() => parseMediaConfig({ MEDIA_STORAGE: "local", MEDIA_LOCAL_SIGNING_SECRET: SECRET, MEDIA_SIGNED_URL_SECONDS: "901" })).toThrow();
    expect(() => parseMediaConfig({ MEDIA_STORAGE: "s3" })).toThrow(/MEDIA_STORAGE/);
  });

  it("r2: separate buckets, https public base without trailing slash", () => {
    expect(parseMediaConfig(r2)).toMatchObject({
      driver: "r2",
      endpoint: "https://0123456789abcdef0123456789abcdef.r2.cloudflarestorage.com",
      privateBucket: "barbearia-privado-teste",
      publicBucket: "barbearia-publico-teste",
      publicBaseUrl: "https://midia.example.test",
      signedUrlSeconds: 300,
    });
    expect(() => parseMediaConfig({ ...r2, R2_PUBLIC_BUCKET: r2.R2_PRIVATE_BUCKET })).toThrow();
    expect(() => parseMediaConfig({ ...r2, R2_PUBLIC_BASE_URL: "http://midia.example.test" })).toThrow();
    expect(() => parseMediaConfig({ ...r2, R2_ACCOUNT_ID: "../evil" })).toThrow();
  });

  it("error messages name the fields, never the values", () => {
    try {
      parseMediaConfig({ ...r2, R2_PUBLIC_BASE_URL: "nope", R2_SECRET_ACCESS_KEY: "" });
      expect.unreachable();
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      expect(message).toContain("R2_PUBLIC_BASE_URL");
      expect(message).not.toContain(r2.R2_ACCESS_KEY_ID);
      expect(message).not.toContain("nope");
    }
  });
});
