import { spawn, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { hash, type Algorithm } from "@node-rs/argon2";

import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";
import type { TestProject } from "vitest/node";

import { resolveTestDatabaseUrl } from "../integration/test-database";

export const E2E_PORT = 3199;
export const E2E_ROOT_DOMAIN = "barbearia.test";

/**
 * Runs the production build (`next start`) against the guarded test database
 * with shops A and B, so the real proxy and routing are exercised over HTTP.
 * Requires `npm run build` first.
 */
export default async function globalSetup(project: TestProject): Promise<() => Promise<void>> {
  if (!existsSync(".next/BUILD_ID")) throw new Error("Run `npm run build` before the e2e tests");
  const databaseUrl = resolveTestDatabaseUrl();

  const pool = new Pool({ connectionString: databaseUrl, max: 1 });
  try {
    await migrate(drizzle(pool), { migrationsFolder: "drizzle" });
    await pool.query("TRUNCATE TABLE haircuts, shops RESTART IDENTITY CASCADE");
    await pool.query(
      "INSERT INTO shops (slug, name) VALUES ('a', 'Barbearia A (fictícia)'), ('b', 'Barbearia B (fictícia)')",
    );
    // Test credentials are random per run: nothing reusable is committed.
    const passwords = { ownerA: newPassword(), barberA: newPassword(), ownerB: newPassword() };
    for (const [slug, username, role, password] of [
      ["a", "dono", "owner", passwords.ownerA],
      ["a", "barbeiro", "barber", passwords.barberA],
      ["b", "dono", "owner", passwords.ownerB],
    ] as const) {
      const passwordHash = await hash(password, { algorithm: 2 as Algorithm, memoryCost: 19_456, timeCost: 2, parallelism: 1 });
      await pool.query(
        "INSERT INTO users (shop_id, username, role, password_hash) SELECT id, $2, $3, $4 FROM shops WHERE slug = $1",
        [slug, username, role, passwordHash],
      );
    }
    project.provide("passwords", passwords);

    // Queue thermometer: A and B always open with the 60 min proposal; A has a fresh
    // normal report, B a report 121 min old (stale). The broken shop has no settings.
    const alwaysOpen = JSON.parse(readFileSync("scripts/queue/sempre-aberta.json", "utf8"));
    await pool.query("INSERT INTO queue_settings (shop_id, config) SELECT id, $1 FROM shops WHERE slug IN ('a', 'b')", [alwaysOpen]);
    await pool.query("INSERT INTO queue_status (shop_id, wait_minutes, paused, updated_at) SELECT id, 25, false, now() FROM shops WHERE slug = 'a'");
    await pool.query(
      "INSERT INTO queue_status (shop_id, wait_minutes, paused, updated_at) SELECT id, 90, false, now() - interval '121 minutes' FROM shops WHERE slug = 'b'",
    );

    await insertCatalogs(pool);

    // Demo identities for A and B, plus a shop whose stored theme is broken (fallback test).
    for (const [slug, file] of [["a", "barbearia-a"], ["b", "barbearia-b"]] as const) {
      const data = JSON.parse(readFileSync(`scripts/themes/${file}.json`, "utf8"));
      await pool.query(
        "INSERT INTO shop_branding (shop_id, theme, content) SELECT id, $2, $3 FROM shops WHERE slug = $1",
        [slug, data.theme, data.content],
      );
    }
    await pool.query("INSERT INTO shops (slug, name) VALUES ('quebrada', 'Barbearia Quebrada (fictícia)')");
    await pool.query(
      "INSERT INTO shop_branding (shop_id, theme, content) SELECT id, $1, $2 FROM shops WHERE slug = 'quebrada'",
      [
        { version: 1, mode: "light", colors: { primary: "red;}body{display:none" }, radius: "huge" },
        { tagline: "<script>alert(1)</script>" },
      ],
    );
  } finally {
    await pool.end();
  }

  // T10 media: local storage in a fresh temporary folder, with a signing secret that exists
  // only for this run (nothing reusable is committed or kept).
  const mediaDir = mkdtempSync(join(tmpdir(), "barbearia-e2e-midia-"));
  const mediaSecret = randomBytes(32).toString("hex");
  project.provide("mediaDir", mediaDir);
  project.provide("mediaSecret", mediaSecret); // lets a test craft an expired link with a valid signature
  const media = { MEDIA_STORAGE: "local", MEDIA_LOCAL_DIR: mediaDir, MEDIA_LOCAL_SIGNING_SECRET: mediaSecret };

  // T11 platform page: local environment, demo links to A and B (plus a slug that does not
  // exist, which must be skipped) and no platform contact, whatever .env.local says.
  const site = { APP_ENV: "local", DEMO_SHOP_SLUGS: "a,b,inexistente", PLATFORM_CONTACT_WHATSAPP: "", PLATFORM_CONTACT_EMAIL: "" };
  // Audit plan C1.2: the per-IP limit needs a header a trusted proxy overwrites. Here the tests
  // play that proxy with a header only security.e2e sends; every other test is never limited.
  const protection = { TRUSTED_CLIENT_IP_HEADER: "x-test-client-ip", RATE_LIMIT_PER_MINUTE: "120", CSP_MODE: "report-only" };

  // Health endpoint: a token that exists only for this run and a backup folder with one
  // recent dump + manifest, so the diagnostics answer with a known state.
  const healthToken = randomBytes(24).toString("hex");
  const backupDir = mkdtempSync(join(tmpdir(), "barbearia-e2e-backup-"));
  const dumpName = `barbearia-${new Date().toISOString().replace(/[:.]/g, "-")}.dump`;
  writeFileSync(join(backupDir, dumpName), "dump-de-teste");
  writeFileSync(
    join(backupDir, `${dumpName}.json`),
    JSON.stringify({ format: 1, createdAt: new Date().toISOString(), database: "barbearia_test", size: 12, sha256: "a".repeat(64) }),
  );
  project.provide("healthToken", healthToken);
  const health = { HEALTH_TOKEN: healthToken, BACKUP_DIR: backupDir };

  // Node directly on the Next entrypoint: on Windows `node_modules/.bin/next`
  // has no extension (only next.cmd), so spawning it without a shell fails.
  const server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(E2E_PORT), "-H", "localhost"], {
    env: {
      ...process.env,
      ...media,
      ...site,
      ...protection,
      ...health,
      NODE_ENV: "production",
      DATABASE_URL: databaseUrl,
      PLATFORM_ROOT_DOMAIN: E2E_ROOT_DOMAIN,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  await waitForReady(server);

  return async () => {
    server.kill("SIGTERM");
    rmSync(mediaDir, { recursive: true, force: true });
    rmSync(backupDir, { recursive: true, force: true });
  };
}

/**
 * Fictitious catalogs (T09). A and B publish different haircuts and categories;
 * A also has a draft (with a category used by nothing published) that must never
 * appear. In A, "Degradê Navalhado A" has cover + before + after and "Clássico na
 * Tesoura A" has no photo. Asset keys are the demo SVGs of features/haircuts.
 */
async function insertCatalogs(pool: Pool): Promise<void> {
  await pool.query(`
    INSERT INTO haircuts (shop_id, name, slug, description, category_label, category_slug, status, position)
    SELECT s.id, v.name, v.slug, v.description, v.label, v.cslug, v.status, v.position
    FROM shops s JOIN (VALUES
      ('a', 'Degradê Navalhado A', 'degrade-navalhado', 'Laterais bem baixas com acabamento na navalha.', 'Degradê', 'degrade', 'published', 1),
      ('a', 'Clássico na Tesoura A', 'classico-tesoura', 'Corte tradicional feito só na tesoura.', 'Clássico', 'classico', 'published', 2),
      ('a', 'Máquina Baixa A', 'maquina-baixa', NULL, NULL, NULL, 'published', 3),
      ('a', 'Rascunho Secreto A', 'rascunho-secreto', 'Não publicado.', 'Experimental', 'experimental', 'draft', 0),
      ('b', 'Barba Completa B', 'barba-completa', 'Barba desenhada com toalha quente.', 'Barba', 'barba', 'published', 1),
      ('b', 'Social Executivo B', 'social-executivo', NULL, 'Social', 'social', 'published', 2)
    ) AS v(shop, name, slug, description, label, cslug, status, position) ON s.slug = v.shop
  `);
  await pool.query(`
    INSERT INTO haircut_photos (shop_id, haircut_id, kind, asset, alt)
    SELECT h.shop_id, h.id, v.kind, v.asset, v.alt
    FROM haircuts h JOIN shops s ON s.id = h.shop_id JOIN (VALUES
      ('a', 'degrade-navalhado', 'cover', 'demo:degrade-capa', 'Ilustração de um degradê com laterais baixas'),
      ('a', 'degrade-navalhado', 'before', 'demo:degrade-antes', 'Ilustração do cabelo comprido antes do corte'),
      ('a', 'degrade-navalhado', 'after', 'demo:degrade-depois', 'Ilustração do degradê pronto'),
      ('a', 'maquina-baixa', 'cover', 'demo:corte-classico', 'Ilustração de um corte curto'),
      ('a', 'rascunho-secreto', 'cover', 'demo:social-capa', 'Ilustração do rascunho secreto'),
      ('b', 'barba-completa', 'cover', 'demo:barba-capa', 'Ilustração de uma barba completa'),
      ('b', 'social-executivo', 'cover', 'demo:social-capa', 'Ilustração de um corte social')
    ) AS v(shop, slug, kind, asset, alt) ON v.shop = s.slug AND v.slug = h.slug
  `);
}

function newPassword(): string {
  return `${randomBytes(12).toString("base64url")} ${randomBytes(6).toString("hex")}`;
}

declare module "vitest" {
  export interface ProvidedContext {
    passwords: { ownerA: string; barberA: string; ownerB: string };
    /** Local media folder of this run (MEDIA_LOCAL_DIR of the server under test). */
    mediaDir: string;
    /** MEDIA_LOCAL_SIGNING_SECRET of this run (random, never committed). */
    mediaSecret: string;
    /** HEALTH_TOKEN of the server under test (random, never committed). */
    healthToken: string;
  }
}

function waitForReady(server: ChildProcess): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("next start did not become ready")), 30_000);
    let output = "";
    const onData = (chunk: Buffer) => {
      output += chunk.toString();
      if (/Ready in|ready started/i.test(output)) {
        clearTimeout(timer);
        resolve();
      }
    };
    server.stdout?.on("data", onData);
    server.stderr?.on("data", (chunk: Buffer) => (output += chunk.toString()));
    server.on("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`next start exited with ${code}: ${output}`));
    });
  });
}
