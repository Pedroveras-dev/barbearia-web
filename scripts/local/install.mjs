import { cpSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";

import pg from "pg";

import { databaseUrl } from "./lib/layout.mjs";
import { verifyLicenseToken } from "./lib/license-file.mjs";
import { ensureCluster, isInitialized, isRunning, missingBinaries, stopCluster, writeAppEnv } from "./postgres.mjs";
import { onboardShop } from "./shop.mjs";
import { createWindowsTasks, plan as servicePlan, writeServiceFiles } from "./service.mjs";
import { tunnelConfig } from "./tunnel.mjs";

/**
 * One-shot installer of a shop's machine.
 *
 *   node tools/install.mjs --source <bundle> --target <home> \
 *     --domain <root domain> --shop <slug> --name "<name>" --owner <username> \
 *     [--license-token <bwlic1...>] [--license-public-key <key>] \
 *     [--tunnel-id <id>] [--port 3000] [--skip-service] [--dry-run]
 *
 * The bundle is the packaged folder (`npm run local:pack` + `runtime/` with
 * Node and PostgreSQL). The installer copies it, initializes the database,
 * applies migrations, creates the shop/owner, verifies and stores the licence,
 * writes the tunnel config and registers the OS service. It never asks for
 * internet access and never elevates privileges by itself.
 */

const REQUIRED_POSTGRES = ["initdb", "pg_ctl", "postgres", "pg_dump", "pg_restore"];

function arg(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? fallback : process.argv[index + 1];
}

function has(name) {
  return process.argv.includes(`--${name}`);
}

function fail(message) {
  throw new Error(message);
}

function validateRootDomain(value) {
  if (!/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/.test(value ?? "")) {
    fail("--domain: informe o domínio raiz (ex.: barbearia.com)");
  }
  return value;
}

function assertBundle(bundle) {
  for (const item of ["server.js", join(".next", "static"), "drizzle", join("tools", "db.mjs"), join("runtime", "postgres", "bin")]) {
    if (!existsSync(join(bundle, item))) fail(`Pacote incompleto em ${bundle}: falta ${item}. Rode \`npm run local:pack\` e inclua o runtime.`);
  }
}

/**
 * Whether a bundle entry is copied over an installation (`path` is relative to
 * the bundle). Only the top-level `data/` (database, licence, backups and
 * secrets of an existing installation) and the build cache are skipped: a
 * package folder named `data` inside node_modules must still be copied.
 */
export function shouldCopy(path) {
  const segments = path.split(/[\\/]/).filter(Boolean);
  if (segments.length === 0) return true;
  if (segments[0] === "data") return false;
  return !(segments[0] === ".next" && segments[1] === "cache");
}

function copyBundle(bundle, target) {
  mkdirSync(target, { recursive: true });
  cpSync(bundle, target, {
    recursive: true,
    force: true,
    filter: (source) => shouldCopy(relative(bundle, source)),
  });
}

/** Smallest postgres cluster info used by the final report. */
async function databaseCounts(layout) {
  const client = new pg.Client({ connectionString: databaseUrl(layout) });
  await client.connect();
  try {
    const shops = await client.query("SELECT count(*)::int AS n FROM shops");
    const migrations = await client.query("SELECT count(*)::int AS n FROM drizzle.__drizzle_migrations");
    return { shops: shops.rows[0].n, migrations: migrations.rows[0].n };
  } finally {
    await client.end();
  }
}

async function main() {
  const bundle = resolve(arg("source", process.cwd()));
  const target = resolve(arg("target", process.env.BARBEARIA_HOME ?? "C:\\BarbeariaWeb"));
  const dryRun = has("dry-run");
  const skipService = has("skip-service");

  if (has("help")) {
    console.log(`
Uso: node tools/install.mjs --source <pacote> --target <pasta> --domain <dominio> \\
  --shop <slug> --name "Nome" --owner <usuario> [opções]

  --license-token <token>       grava e verifica a licença offline
  --license-public-key <chave>  chave pública Ed25519 que acompanha a instalação
  --tunnel-id <id>              escreve data/cloudflared/config.yml
  --port <porta>                padrão 3000
  --skip-service                não registra o serviço do sistema
  --dry-run                     mostra o plano e não altera nada
`);
    return;
  }

  const rootDomain = validateRootDomain(arg("domain", process.env.PLATFORM_ROOT_DOMAIN));
  const shopSlug = arg("shop", process.env.SHOP_SLUG);
  const shopName = arg("name", process.env.SHOP_NAME);
  const owner = arg("owner", process.env.SHOP_OWNER ?? "dono");
  const operator = arg("operator", process.env.INSTALL_OPERATOR ?? "instalador");
  const port = Number(arg("port", "3000"));
  const tunnelId = arg("tunnel-id", process.env.CLOUDFLARE_TUNNEL_ID);
  const licenseToken = arg("license-token", process.env.LICENSE_TOKEN);
  const licensePublicKey = arg("license-public-key", process.env.LICENSE_PUBLIC_KEY);

  assertBundle(bundle);

  if (process.platform !== "win32" && !join(target).startsWith("/")) {
    fail("--target deve ser um caminho absoluto no Linux (ex.: /opt/barbearia)");
  }
  if (licenseToken && licensePublicKey) {
    const payload = verifyLicenseToken({ token: licenseToken, publicKey: licensePublicKey });
    if (shopSlug && payload.shopSlug !== shopSlug) {
      fail(`A licença é da barbearia "${payload.shopSlug}", não de "${shopSlug}".`);
    }
    console.log(`Licença verificada: barbearia ${payload.shopSlug}, válida até ${payload.validUntil}`);
  } else if (licenseToken || licensePublicKey) {
    fail("Informe --license-token e --license-public-key juntos (ou nenhum dos dois para instalar sem licença).");
  }

  const steps = [
    `copiar ${bundle} -> ${target}`,
    "inicializar PostgreSQL e aplicar migrações",
    "escrever data/app.env com segredos gerados",
    shopSlug ? `criar a barbearia "${shopSlug}" e o dono "${owner}"` : "não criar barbearia (--shop ausente)",
    licenseToken ? "gravar a licença verificada em data/license.json" : "sem licença (somente leitura até instalar)",
    tunnelId ? `escrever data/cloudflared/config.yml (${tunnelId})` : "sem túnel configurado",
    skipService ? "não registrar serviço do sistema" : "registrar serviço/tarefas do sistema",
  ];
  if (dryRun) {
    console.log(JSON.stringify({ bundle, target, rootDomain, port, steps }, null, 2));
    return;
  }

  // From here on, every tool points at the target installation.
  process.env.BARBEARIA_HOME = target;
  process.env.BARBEARIA_APP_DIR = target;
  process.env.BARBEARIA_DATA_DIR = join(target, "data");
  process.env.BACKUP_DIR = join(target, "data", "backups");
  process.env.MIGRATIONS_DIR = join(target, "drizzle");
  process.env.POSTGRES_BIN_DIR = join(target, "runtime", "postgres", "bin");
  process.env.POSTGRES_DATA_DIR = join(target, "data", "postgres");
  process.env.POSTGRES_PORT = process.env.POSTGRES_PORT ?? "54329";
  process.env.PLATFORM_ROOT_DOMAIN = rootDomain;
  process.env.APP_PORT = String(port);
  process.env.LICENSE_FILE = join(target, "data", "license.json");
  if (licensePublicKey) process.env.LICENSE_PUBLIC_KEY = licensePublicKey;

  const layout = {
    appDir: target,
    dataDir: join(target, "data"),
    dbDir: join(target, "data", "postgres"),
    backupDir: join(target, "data", "backups"),
    logDir: join(target, "data", "logs"),
    licenseFile: join(target, "data", "license.json"),
    passwordFile: join(target, "data", "secrets", "postgres-password"),
    migrationsDir: join(target, "drizzle"),
    postgresBinDir: join(target, "runtime", "postgres", "bin"),
    db: {
      host: "127.0.0.1",
      port: Number(process.env.POSTGRES_PORT),
      user: process.env.POSTGRES_USER ?? "barbearia",
      password: null,
      database: process.env.POSTGRES_DB ?? "barbearia",
    },
  };

  // An update runs while the previous installation still has PostgreSQL up,
  // and its DLLs are locked on Windows: stop it before copying the runtime.
  if (isInitialized(layout) && isRunning(layout)) {
    console.log("• Parando o PostgreSQL da instalação anterior...");
    stopCluster(layout);
  }

  if (bundle !== target) copyBundle(bundle, target);

  const missing = missingBinaries(layout, REQUIRED_POSTGRES);
  if (missing.length > 0) fail(`PostgreSQL portátil ausente em ${layout.postgresBinDir}: ${missing.join(", ")}`);

  console.log("• Inicializando banco...");
  const cluster = await ensureCluster(layout, { log: (line) => console.log(`  ${line}`) });
  const envPath = writeAppEnv(layout);
  console.log(`• Ambiente escrito em ${envPath}`);

  let shop = null;
  if (shopSlug) {
    const client = new pg.Client({ connectionString: databaseUrl(layout) });
    await client.connect();
    try {
      const existing = await client.query("SELECT id FROM shops WHERE slug = $1", [shopSlug]);
      if (existing.rowCount > 0) {
        console.log(`• Barbearia "${shopSlug}" já existe; mantendo dados.`);
        shop = { slug: shopSlug, existing: true };
      } else {
        const created = await onboardShop(client, { slug: shopSlug, name: shopName, owner }, { operator });
        console.log(`• Barbearia criada: ${created.slug} (${created.shopId}); dono: ${created.owner}`);
        console.log(`\n  Código de definição de senha (use uma vez): ${created.token}\n  Válido até ${created.expiresAt.toISOString()}.\n`);
        shop = { slug: created.slug, existing: false };
      }
    } finally {
      await client.end();
    }
  }

  if (licenseToken) {
    // Both secrets exist now; the app validates the signature on every read.
    mkdirSync(layout.dataDir, { recursive: true });
    writeFileSync(layout.licenseFile, `${licenseToken.trim()}\n`, { encoding: "utf8", mode: 0o600 });
    console.log(`• Licença gravada em ${layout.licenseFile}`);
  }

  if (tunnelId) {
    const configDir = join(layout.dataDir, "cloudflared");
    mkdirSync(configDir, { recursive: true });
    const credentialsFile = join(configDir, `${tunnelId}.json`);
    const text = tunnelConfig({
      tunnelId,
      credentialsFile,
      rootDomain,
      appPort: port,
    });
    writeFileSync(join(configDir, "config.yml"), text, { encoding: "utf8", mode: 0o600 });
    console.log(`• Túnel escrito em ${join(configDir, "config.yml")} (credenciais: ${credentialsFile})`);
  }

  if (!skipService) {
    const service = servicePlan(layout);
    if (service.platform === "win32") {
      const failed = createWindowsTasks(service).filter((task) => !task.ok).map((task) => task.name);
      if (failed.length > 0) {
        console.error(`• Não foi possível criar as tarefas ${failed.join(", ")}. Abra um PowerShell como Administrador e rode:`);
        console.error(`  node "${join(target, "tools", "service.mjs")}" install`);
        process.exitCode = 1;
      } else {
        console.log("• Tarefas do Windows criadas (app no boot, watchdog 5 min, backup diário).");
      }
    } else {
      writeServiceFiles(service);
      console.log(`• Arquivos do systemd escritos em ${service.filesDir}; rode os comandos abaixo para ativar:`);
      console.log(service.installCommands.map((line) => `  ${line}`).join("\n"));
    }
  }

  const counts = await databaseCounts(layout);
  console.log(
    JSON.stringify(
      {
        installed: true,
        target,
        rootDomain,
        port,
        shop,
        migrations: cluster.migrations,
        database: counts,
        healthTokenFile: join(layout.dataDir, "secrets", "health-token"),
        nextSteps: [
          `Inicie o serviço (Windows: schtasks /Run /TN BarbeariaWeb; Linux: sudo systemctl start barbearia-web)`,
          `Verifique http://localhost:${port}/api/health (com o cabeçalho Host: ${rootDomain})`,
          tunnelId ? "Inicie o cloudflared apontando para data/cloudflared/config.yml" : "Configure o túnel com tools/tunnel.mjs",
        ],
      },
      null,
      2,
    ),
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
