import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

import { ensureDir, resolveLayout } from "./lib/layout.mjs";

/**
 * Cloudflare Tunnel configuration for one installation.
 *
 * The platform team creates the named tunnel and the DNS records once (the
 * wildcard `*.<root>` must be a proxied CNAME); this tool writes the ingress
 * rules the local `cloudflared` reads, so every shop host reaches the app with
 * the original `Host` header — the app routes by it.
 *
 *   node tools/tunnel.mjs plan --id <tunnel-id> --domain <root> [--write]
 *   node tools/tunnel.mjs plan --id <tunnel-id> --domain <root> --port 3000
 *
 * Nothing here needs the Cloudflare account: no token is stored on the shop's
 * machine beyond the tunnel credentials file that cloudflared itself creates.
 */

const ROOT_DOMAIN = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/;

export function tunnelConfig({ tunnelId, credentialsFile, rootDomain, appPort = 3000, localHost = "127.0.0.1" }) {
  if (!/^[a-z0-9-]{8,64}$/.test(tunnelId ?? "")) throw new Error("tunnel: id inválido (minúsculas, números e hífen)");
  if (!ROOT_DOMAIN.test(rootDomain ?? "")) throw new Error("domain: domínio raiz inválido");
  if (!Number.isInteger(appPort) || appPort < 1 || appPort > 65_535) throw new Error("port: porta inválida");
  if (!credentialsFile) throw new Error("credentials: caminho do arquivo de credenciais ausente");

  const service = `http://${localHost}:${appPort}`;
  return [
    `# Gerado por tools/tunnel.mjs — uma instalação, uma barbearia.`,
    `tunnel: ${tunnelId}`,
    `credentials-file: ${credentialsFile}`,
    "no-autoupdate: true",
    "",
    "ingress:",
    `  - hostname: ${rootDomain}`,
    `    service: ${service}`,
    `  - hostname: www.${rootDomain}`,
    `    service: ${service}`,
    `  - hostname: "*.${rootDomain}"`,
    `    service: ${service}`,
    "  - service: http_status:404",
    "",
  ].join("\n");
}

/** Commands the platform team runs once, and the shop machine runs afterwards. */
export function tunnelCommands({ tunnelId, rootDomain, configPath }) {
  return {
    once: [
      `cloudflared tunnel create ${tunnelId}`,
      `# No DNS da Cloudflare: CNAME * -> ${tunnelId}.cfargotunnel.com (proxied)`,
      `# e CNAME ${rootDomain} / www.${rootDomain} -> ${tunnelId}.cfargotunnel.com (proxied)`,
    ],
    run: [`cloudflared tunnel --config ${configPath} run ${tunnelId}`],
    installService:
      process.platform === "win32"
        ? ["cloudflared service install", "# depois: sc.exe start cloudflared"]
        : ["sudo systemctl enable --now cloudflared"],
  };
}

function arg(name, fallback) {
  const index = process.argv.indexOf(`--${name}`);
  return index === -1 ? fallback : process.argv[index + 1];
}

function has(name) {
  return process.argv.includes(`--${name}`);
}

async function main() {
  const layout = resolveLayout();
  const tunnelId = arg("id", process.env.CLOUDFLARE_TUNNEL_ID ?? "");
  const rootDomain = arg("domain", process.env.PLATFORM_ROOT_DOMAIN ?? "");
  const appPort = Number(arg("port", process.env.APP_PORT ?? process.env.PORT ?? "3000"));
  const configDir = arg("dir", join(layout.dataDir, "cloudflared"));
  const configPath = join(configDir, "config.yml");
  const credentialsFile = arg("credentials", join(configDir, `${tunnelId}.json`));

  const text = tunnelConfig({ tunnelId, credentialsFile, rootDomain, appPort });
  const result = { configPath, credentialsFile, commands: tunnelCommands({ tunnelId, rootDomain, configPath }) };

  if (has("write")) {
    ensureDir(configDir);
    writeFileSync(configPath, text, { encoding: "utf8", mode: 0o600 });
    result.written = true;
  } else {
    result.config = text;
  }
  result.credentialsPresent = existsSync(credentialsFile);
  console.log(JSON.stringify(result, null, 2));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
