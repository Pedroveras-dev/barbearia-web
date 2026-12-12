import { createHash, randomBytes } from "node:crypto";
import { pathToFileURL } from "node:url";

import pg from "pg";

import { loadAppEnv } from "./lib/env-file.mjs";
import { databaseUrl, resolveLayout } from "./lib/layout.mjs";

/**
 * Onboarding of the single shop of an on-premise installation, without the
 * development toolchain (the packaged folder has no tsx): shop + owner without
 * a password + a one-time setup code, in one transaction, with the same audit
 * trail the platform's `npm run shop:create` writes.
 *
 *   node tools/shop.mjs --slug minha-barbearia --name "Minha Barbearia" \
 *     --owner dono --operator "Equipe"
 *
 * The code is printed once and never stored in clear.
 */

const GUIDE_RESERVED = ["www", "api", "painel", "admin", "app", "status"];
const PROPOSED_RESERVED = ["mail", "staging", "cdn", "static", "assets", "docs", "suporte", "plataforma", "operador"];
export const RESERVED_SLUGS = new Set([...GUIDE_RESERVED, ...PROPOSED_RESERVED]);
const SLUG = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;
const USERNAME = /^[a-z0-9][a-z0-9._-]{1,30}[a-z0-9]$/;

export function validateShopInput({ slug, name, owner }) {
  const value = String(slug ?? "").trim().toLowerCase();
  if (value.length < 1 || value.length > 63 || !SLUG.test(value)) {
    throw new Error("slug: use letras minúsculas, números e hífen interno (1–63)");
  }
  if (RESERVED_SLUGS.has(value)) throw new Error("slug: endereço reservado pela plataforma");
  const shopName = String(name ?? "").trim();
  if (shopName.length < 1 || shopName.length > 120) throw new Error("name: informe o nome da barbearia (1–120)");
  const ownerUsername = String(owner ?? "").normalize("NFKC").trim().toLowerCase();
  if (!USERNAME.test(ownerUsername)) throw new Error("owner: usuário inválido (3–32: a-z, 0-9, . _ -)");
  return { slug: value, name: shopName, owner: ownerUsername };
}

const hashToken = (token) => createHash("sha256").update(token).digest("hex");

export async function onboardShop(client, input, { now = new Date(), tokenMinutes = 15, operator = "instalador" } = {}) {
  const { slug, name, owner } = validateShopInput(input);
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(now.getTime() + tokenMinutes * 60_000);

  await client.query("BEGIN");
  try {
    const shop = await client.query(
      "INSERT INTO shops (slug, name, created_at) VALUES ($1, $2, $3) RETURNING id",
      [slug, name, now],
    );
    const shopId = shop.rows[0].id;
    const user = await client.query(
      "INSERT INTO users (shop_id, username, role, created_at, updated_at) VALUES ($1, $2, 'owner', $3, $3) RETURNING id",
      [shopId, owner, now],
    );
    const userId = user.rows[0].id;
    await client.query(
      "INSERT INTO password_tokens (shop_id, user_id, token_hash, purpose, expires_at, created_at) VALUES ($1, $2, $3, 'setup', $4, $5)",
      [shopId, userId, hashToken(token), expiresAt, now],
    );
    for (const action of ["shop.onboarded", "password_token.issued"]) {
      await client.query(
        `INSERT INTO audit_events (shop_id, actor_type, actor_label, action, target_user_id, reason, created_at)
         VALUES ($1, 'operator', $2, $3, $4, $5, $6)`,
        [shopId, operator, action, userId, action === "password_token.issued" ? "setup" : null, now],
      );
    }
    await client.query("COMMIT");
    return { shopId, slug, name, owner, token, expiresAt };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    if (error?.code === "23505") throw new Error("slug: endereço já está em uso");
    throw error;
  }
}

function arg(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? fallback : process.argv[index + 1];
}

async function main() {
  const bootstrap = resolveLayout();
  // The installer writes data/app.env after the database exists; loading it
  // here keeps DATABASE_URL (port included) in one place.
  loadAppEnv(bootstrap.dataDir);
  const layout = resolveLayout();
  const client = new pg.Client({ connectionString: databaseUrl(layout) });
  await client.connect();
  try {
    const tokenMinutes = Number(process.env.AUTH_PASSWORD_TOKEN_MINUTES ?? "15");
    const result = await onboardShop(
      client,
      { slug: arg("slug"), name: arg("name"), owner: arg("owner") },
      { tokenMinutes: Number.isFinite(tokenMinutes) ? tokenMinutes : 15, operator: arg("operator", "instalador") },
    );
    console.log(JSON.stringify({ shopId: result.shopId, slug: result.slug, owner: result.owner, expiresAt: result.expiresAt }, null, 2));
    console.log(`\nCódigo de definição de senha (válido até ${result.expiresAt.toISOString()}, use uma vez):\n  ${result.token}\n`);
  } finally {
    await client.end();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
