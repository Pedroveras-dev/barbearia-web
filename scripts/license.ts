import { randomUUID } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";

import {
  addDays,
  LICENSE_DEFAULT_GRACE_DAYS,
  LICENSE_DEFAULT_VALID_DAYS,
  LICENSE_MAX_VALID_DAYS,
  licensePayloadSchema,
  type LicensePayload,
} from "@/server/license/contract";
import { generateKeyPair, issueToken, verifyToken } from "@/server/license/crypto";
import { parseLicenseConfig } from "@/server/license/config";
import { inspectLicense, installLicense, readLicenseToken } from "@/server/license/store";

import { loadLocalEnv } from "./load-local-env";

/**
 * Offline licence tooling. Only the platform team runs `keygen` and `issue`;
 * a shop installation only runs `install` and `status`.
 *
 *   npm run license:keygen
 *   npm run license:issue -- --shop minha-barbearia --out licenca.txt
 *   npm run license:install -- --file licenca.txt --shop minha-barbearia
 *   npm run license:status -- --shop minha-barbearia
 */
const USAGE = `Uso: npm run license:<comando> -- [opções]

Comandos:
  keygen    Gera um par Ed25519 (guarde a chave privada fora da instalação).
  issue     Assina uma licença. Exige LICENSE_PRIVATE_KEY no ambiente ou --key-file.
  install   Verifica e instala um token. Exige LICENSE_PUBLIC_KEY no ambiente.
  status    Mostra o estado atual da licença instalada (exit 1 se somente leitura).
  inspect   Confere um token sem instalá-lo.

Opções:
  --shop <slug>        slug da barbearia
  --shop-id <uuid>     id da barbearia (opcional, vínculo mais forte)
  --days <n>           validade em dias (padrão ${LICENSE_DEFAULT_VALID_DAYS})
  --grace <n>          tolerância em dias (padrão ${LICENSE_DEFAULT_GRACE_DAYS})
  --id <uuid>          id da licença (padrão: aleatório)
  --issued-at <iso>    data de emissão (padrão: agora)
  --note <texto>       observação curta, sem dados pessoais
  --out <arquivo>      grava o token em arquivo
  --file <arquivo>     token de entrada (install/inspect)
  --token <texto>      token inline (install/inspect)
  --key-file <arquivo> chave privada (issue)
  --public-key <texto> chave pública (install/inspect)
  --path <arquivo>     sobrescreve LICENSE_FILE (install)
`;

function required(value: string | undefined, name: string): string {
  if (!value || value.trim().length === 0) throw new Error(`${name} é obrigatório`);
  return value.trim();
}

function positiveInt(value: string | undefined, name: string, fallback: number): number {
  if (value === undefined) return fallback;
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed <= 0) throw new Error(`${name} deve ser um inteiro positivo`);
  return parsed;
}

function publicKeyFrom(values: { "public-key"?: string }): string {
  return values["public-key"]?.trim() || process.env.LICENSE_PUBLIC_KEY?.trim() || "";
}

function privateKeyFrom(values: { "key-file"?: string }): string {
  if (values["key-file"]) return readFileSync(values["key-file"], "utf8").trim();
  return process.env.LICENSE_PRIVATE_KEY?.trim() ?? "";
}

function tokenFrom(values: { file?: string; token?: string }): string {
  if (values.token) return values.token.trim();
  if (values.file) return readFileSync(values.file, "utf8").trim();
  throw new Error("Informe --file ou --token");
}

function printPayload(payload: LicensePayload): void {
  console.log(JSON.stringify(payload, null, 2));
}

function commandKeygen(): void {
  const pair = generateKeyPair();
  console.error("Guarde a chave privada fora da instalação. Ela nunca vai para o cliente.");
  console.log(`LICENSE_PUBLIC_KEY=${pair.publicKey}`);
  console.log(`LICENSE_PRIVATE_KEY=${pair.privateKey}`);
}

function commandIssue(values: Record<string, string | undefined>): void {
  const shopSlug = required(values.shop, "--shop");
  const privateKey = privateKeyFrom(values);
  if (!privateKey) throw new Error("LICENSE_PRIVATE_KEY ausente ou vazia (ou use --key-file)");

  const days = positiveInt(values.days, "--days", LICENSE_DEFAULT_VALID_DAYS);
  if (days > LICENSE_MAX_VALID_DAYS) throw new Error(`--days não pode passar de ${LICENSE_MAX_VALID_DAYS}`);
  const graceDays = positiveInt(values.grace, "--grace", LICENSE_DEFAULT_GRACE_DAYS);
  if (graceDays > 90) throw new Error("--grace não pode passar de 90");

  const issuedAt = values["issued-at"] ? new Date(values["issued-at"]) : new Date();
  if (Number.isNaN(issuedAt.getTime())) throw new Error("--issued-at inválida");

  const payload = licensePayloadSchema.parse({
    v: 1,
    licenseId: values.id ?? randomUUID(),
    shopSlug,
    ...(values["shop-id"] ? { shopId: values["shop-id"] } : {}),
    plan: "base",
    issuedAt: issuedAt.toISOString(),
    validUntil: addDays(issuedAt, days),
    graceDays,
    ...(values.note ? { note: values.note } : {}),
  });

  const token = issueToken(payload, privateKey);
  if (values.out) {
    writeFileSync(values.out, `${token}\n`, { encoding: "utf8", mode: 0o600 });
    console.error(`Licença gravada em ${values.out}`);
    printPayload(payload);
  } else {
    console.log(token);
  }
}

async function commandInstall(values: Record<string, string | undefined>): Promise<void> {
  const config = parseLicenseConfig(process.env);
  const publicKey = publicKeyFrom(values);
  if (!publicKey) throw new Error("LICENSE_PUBLIC_KEY ausente (ou use --public-key)");
  const tokenPath = values.path ?? config.tokenPath;
  const payload = await installLicense({
    token: tokenFrom(values),
    publicKey,
    tokenPath,
    expectedShopSlug: values.shop ?? null,
    expectedShopId: values["shop-id"] ?? null,
  });
  console.error(`Licença instalada em ${tokenPath}`);
  printPayload(payload);
}

async function commandStatus(values: Record<string, string | undefined>): Promise<number> {
  const config = parseLicenseConfig(process.env);
  const { evaluation } = await inspectLicense({
    tokenPath: config.tokenPath,
    clockPath: config.clockPath,
    publicKey: config.publicKey,
    expectedShopSlug: values.shop ?? null,
    expectedShopId: values["shop-id"] ?? null,
    rollbackToleranceMs: config.rollbackToleranceMs,
    updateClock: false,
  });
  console.log(JSON.stringify(evaluation, null, 2));
  return evaluation.canWrite ? 0 : 1;
}

async function commandInspect(values: Record<string, string | undefined>): Promise<number> {
  const publicKey = publicKeyFrom(values);
  if (!publicKey) throw new Error("LICENSE_PUBLIC_KEY ausente (ou use --public-key)");
  const token = values.file ? await readLicenseToken(values.file) : tokenFrom(values);
  if (!token) throw new Error("Token não encontrado");
  const verified = verifyToken(token, publicKey);
  printPayload(verified.payload);
  return 0;
}

async function main(): Promise<void> {
  loadLocalEnv();
  const [command, ...rest] = process.argv.slice(2);
  if (!command || command === "help" || command === "--help") {
    console.log(USAGE);
    return;
  }
  const { values } = parseArgs({
    args: rest,
    allowPositionals: false,
    options: {
      shop: { type: "string" },
      "shop-id": { type: "string" },
      days: { type: "string" },
      grace: { type: "string" },
      id: { type: "string" },
      "issued-at": { type: "string" },
      note: { type: "string" },
      out: { type: "string" },
      file: { type: "string" },
      token: { type: "string" },
      "key-file": { type: "string" },
      "public-key": { type: "string" },
      path: { type: "string" },
    },
  });

  if (command === "keygen") return commandKeygen();
  if (command === "issue") return commandIssue(values);
  if (command === "install") return commandInstall(values);
  if (command === "status") process.exitCode = await commandStatus(values);
  else if (command === "inspect") process.exitCode = await commandInspect(values);
  else {
    console.error(`Comando desconhecido: ${command}`);
    console.error(USAGE);
    process.exitCode = 2;
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
