import "server-only";

import { processSingleton } from "@/lib/process-singleton";

import { parseLicenseConfig, type LicenseConfig } from "./config";
import { installLicense, inspectLicense, type LicenseSnapshot } from "./store";
import type { LicenseEvaluation } from "./policy";

export type { LicenseConfig } from "./config";
export type { LicenseEvaluation, LicenseState } from "./policy";
export type { LicensePayload } from "./contract";

const config = processSingleton<LicenseConfig>("license-config", () => parseLicenseConfig(process.env));

export function getLicenseConfig(): LicenseConfig {
  return config;
}

export type LicenseTarget = { shopSlug?: string | null; shopId?: string | null };

/**
 * Current licence state of this installation. Reading it is cheap (two small
 * files) and intentionally not cached: the answer changes with the clock.
 */
export async function getLicenseStatus(target: LicenseTarget = {}): Promise<LicenseSnapshot> {
  const current = getLicenseConfig();
  return inspectLicense({
    tokenPath: current.tokenPath,
    clockPath: current.clockPath,
    publicKey: current.publicKey,
    expectedShopSlug: target.shopSlug,
    expectedShopId: target.shopId,
    rollbackToleranceMs: current.rollbackToleranceMs,
  });
}

/** Thrown by mutations when the licence does not allow writing. Exposes no personal data. */
export class LicenseWriteBlockedError extends Error {
  constructor(readonly evaluation: LicenseEvaluation) {
    super(
      evaluation.state === "expired"
        ? "A licença venceu e o prazo de tolerância acabou. O sistema está em somente leitura; exporte os dados e renove a licença."
        : "A licença não permite alterações. O sistema está em somente leitura; exporte os dados e fale com o suporte.",
    );
    this.name = "LicenseWriteBlockedError";
  }
}

/**
 * Guard for mutations (cashier, queue, agenda). Call it next to the write,
 * never once at startup: a licence can expire while the process is running.
 */
export async function assertWritable(target: LicenseTarget = {}): Promise<LicenseEvaluation> {
  const { evaluation } = await getLicenseStatus(target);
  if (!evaluation.canWrite) throw new LicenseWriteBlockedError(evaluation);
  return evaluation;
}

/** Installs a token after verifying it. Used by `npm run license:install`. */
export async function installLicenseForShop(input: {
  token: string;
  publicKey: string;
  tokenPath?: string;
  shopSlug?: string | null;
  shopId?: string | null;
}) {
  const current = getLicenseConfig();
  return installLicense({
    token: input.token,
    publicKey: input.publicKey,
    tokenPath: input.tokenPath ?? current.tokenPath,
    expectedShopSlug: input.shopSlug,
    expectedShopId: input.shopId,
  });
}
