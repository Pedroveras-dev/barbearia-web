import "server-only";

import { z } from "zod";

/**
 * Media storage configuration (MIDIA.md §5), server only and read lazily.
 * Values are never logged or exposed (no NEXT_PUBLIC_*); errors name fields only.
 * MEDIA_STORAGE unset → null: uploads are refused and public reads show no media.
 */
export type LocalMediaConfig = { driver: "local"; dir: string; signingSecret: string; signedUrlSeconds: number };
export type R2MediaConfig = {
  driver: "r2";
  endpoint: string;
  accessKeyId: string;
  secretAccessKey: string;
  privateBucket: string;
  publicBucket: string;
  publicBaseUrl: string;
  signedUrlSeconds: number;
};
export type MediaConfig = LocalMediaConfig | R2MediaConfig;

const seconds = z.coerce.number().int().min(60).max(900).default(300);
const bucket = z.string().regex(/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/);

const localSchema = z.object({
  MEDIA_STORAGE: z.literal("local"),
  MEDIA_LOCAL_DIR: z.string().min(1).default(".data/media"),
  MEDIA_LOCAL_SIGNING_SECRET: z.string().min(32),
  MEDIA_SIGNED_URL_SECONDS: seconds,
});

const r2Schema = z
  .object({
    MEDIA_STORAGE: z.literal("r2"),
    R2_ACCOUNT_ID: z.string().regex(/^[a-z0-9]{1,64}$/i),
    R2_ACCESS_KEY_ID: z.string().min(1),
    R2_SECRET_ACCESS_KEY: z.string().min(1),
    R2_PRIVATE_BUCKET: bucket,
    R2_PUBLIC_BUCKET: bucket,
    R2_PUBLIC_BASE_URL: z.url({ protocol: /^https$/ }),
    MEDIA_SIGNED_URL_SECONDS: seconds,
  })
  .refine((env) => env.R2_PRIVATE_BUCKET !== env.R2_PUBLIC_BUCKET, { path: ["R2_PUBLIC_BUCKET"], message: "Buckets must differ" });

function fields(error: z.ZodError): string {
  return [...new Set(error.issues.map((issue) => issue.path.join(".")))].join(", ");
}

/** Pure parser (tests pass their own env). Throws naming the invalid fields only. */
export function parseMediaConfig(env: Record<string, string | undefined>): MediaConfig | null {
  const driver = env.MEDIA_STORAGE;
  if (driver === undefined || driver === "") return null;
  const values = Object.fromEntries(Object.entries(env).filter(([, value]) => value !== ""));
  if (driver === "local") {
    const parsed = localSchema.safeParse(values);
    if (!parsed.success) throw new Error(`Invalid media environment: ${fields(parsed.error)}`);
    const data = parsed.data;
    return { driver: "local", dir: data.MEDIA_LOCAL_DIR, signingSecret: data.MEDIA_LOCAL_SIGNING_SECRET, signedUrlSeconds: data.MEDIA_SIGNED_URL_SECONDS };
  }
  if (driver === "r2") {
    const parsed = r2Schema.safeParse(values);
    if (!parsed.success) throw new Error(`Invalid media environment: ${fields(parsed.error)}`);
    const data = parsed.data;
    return {
      driver: "r2",
      endpoint: `https://${data.R2_ACCOUNT_ID.toLowerCase()}.r2.cloudflarestorage.com`,
      accessKeyId: data.R2_ACCESS_KEY_ID,
      secretAccessKey: data.R2_SECRET_ACCESS_KEY,
      privateBucket: data.R2_PRIVATE_BUCKET,
      publicBucket: data.R2_PUBLIC_BUCKET,
      publicBaseUrl: data.R2_PUBLIC_BASE_URL.replace(/\/+$/, ""),
      signedUrlSeconds: data.MEDIA_SIGNED_URL_SECONDS,
    };
  }
  throw new Error("Invalid media environment: MEDIA_STORAGE");
}

let cached: { value: MediaConfig | null } | undefined;

export function getMediaConfig(): MediaConfig | null {
  cached ??= { value: parseMediaConfig(process.env) };
  return cached.value;
}

/** URL of a public object as the browser sees it (no storage SDK needed). */
export function publicObjectUrl(config: MediaConfig, key: string): string {
  return config.driver === "local" ? `/midia/${key}` : `${config.publicBaseUrl}/${key}`;
}
