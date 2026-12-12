import { generateKeyPairSync, sign } from "node:crypto";

import { describe, expect, it } from "vitest";

import { applyEnvFile, loadAppEnv, parseEnvFile } from "../../scripts/local/lib/env-file.mjs";
import { verifyLicenseToken } from "../../scripts/local/lib/license-file.mjs";
import { systemdUnits, windowsPlan } from "../../scripts/local/lib/service-plan.mjs";
import { validateShopInput } from "../../scripts/local/shop.mjs";
import { tunnelConfig } from "../../scripts/local/tunnel.mjs";

describe("app.env", () => {
  it("parses comments, quotes and ignores malformed lines", () => {
    const text = [
      "# comment",
      "DATABASE_URL=postgres://user:pw@127.0.0.1:54329/barbearia",
      'PORT="3000"',
      "",
      "sem_igual",
      "lowercase=no",
      "HEALTH_TOKEN=abc123",
    ].join("\n");
    expect(parseEnvFile(text)).toEqual({
      DATABASE_URL: "postgres://user:pw@127.0.0.1:54329/barbearia",
      PORT: "3000",
      HEALTH_TOKEN: "abc123",
    });
  });

  it("never overrides a value the process already defines", () => {
    const env: Record<string, string | undefined> = { PORT: "4000" };
    applyEnvFile("PORT=3000\nLICENSE_FILE=/x/license.json", env as NodeJS.ProcessEnv);
    expect(env).toEqual({ PORT: "4000", LICENSE_FILE: "/x/license.json" });
  });

  it("loads app.env only when the file exists", () => {
    const env: Record<string, string | undefined> = {};
    expect(loadAppEnv("C:/nao/existe", env as NodeJS.ProcessEnv)).toBeNull();
    expect(env).toEqual({});
  });
});

describe("service plan", () => {
  const paths = {
    nodeExe: "C:\\Program Files\\nodejs\\node.exe",
    startScript: "C:\\Barbearia Web\\tools\\start.mjs",
    watchdogScript: "C:\\Barbearia Web\\tools\\watchdog.mjs",
    backupScript: "C:\\Barbearia Web\\tools\\backup.mjs",
  };

  it("creates three Windows tasks with quoted paths and no shell", () => {
    const plan = windowsPlan(paths);
    expect(plan.tasks.map((task) => task.name)).toEqual(["BarbeariaWeb", "BarbeariaWebWatchdog", "BarbeariaWebBackup"]);
    const app = plan.tasks[0];
    expect(app.create.command).toBe("schtasks.exe");
    expect(app.create.args).toContain("ONSTART");
    expect(app.create.args).toEqual(expect.arrayContaining(["/RL", "HIGHEST"]));
    expect(app.create.args[app.create.args.indexOf("/TR") + 1]).toContain('"C:\\Program Files\\nodejs\\node.exe"');
    expect(plan.tasks[1].create.args).toEqual(expect.arrayContaining(["/SC", "MINUTE", "/MO", "5"]));
    expect(plan.tasks[2].create.args).toEqual(expect.arrayContaining(["/SC", "DAILY", "/ST", "03:00"]));
  });

  it("writes systemd units with restart, environment file and a daily backup timer", () => {
    const units = systemdUnits({
      nodeExe: "/usr/bin/node",
      startScript: "/opt/barbearia/tools/start.mjs",
      backupScript: "/opt/barbearia/tools/backup.mjs",
      appDir: "/opt/barbearia",
      dataDir: "/opt/barbearia/data",
      slug: "barbearia-do-ze",
    });
    expect(units.files["barbearia-web.service"]).toContain("Restart=always");
    expect(units.files["barbearia-web.service"]).toContain("EnvironmentFile=/opt/barbearia/data/app.env");
    expect(units.files["barbearia-web.service"]).toContain('ExecStart="/usr/bin/node" "/opt/barbearia/tools/start.mjs"');
    expect(units.files["barbearia-backup.service"]).toContain("backup.mjs\" --keep 30");
    expect(units.files["barbearia-backup.timer"]).toContain("OnCalendar=*-*-* 03:00:00");
  });
});

describe("tunnel config", () => {
  it("serves the apex, www and every shop host on the local port", () => {
    const text = tunnelConfig({
      tunnelId: "1234abcd-0000-4000-8000-000000000000".slice(0, 36),
      credentialsFile: "/opt/barbearia/data/cloudflared/tunnel.json",
      rootDomain: "barbearia.com",
      appPort: 3000,
    });
    expect(text).toContain("tunnel: 1234abcd-0000-4000-8000-0000");
    expect(text).toContain("ingress:");
    expect(text).toContain("- hostname: barbearia.com\n    service: http://127.0.0.1:3000");
    expect(text).toContain("- hostname: www.barbearia.com");
    expect(text).toContain('- hostname: "*.barbearia.com"');
    expect(text).toContain("http_status:404");
  });

  it("refuses invalid ids, domains and ports", () => {
    const base = { credentialsFile: "/x.json", rootDomain: "barbearia.com", appPort: 3000 };
    expect(() => tunnelConfig({ ...base, tunnelId: "" })).toThrow(/tunnel/);
    expect(() => tunnelConfig({ ...base, tunnelId: "abcdefgh", rootDomain: "localhost" })).toThrow(/domínio/);
    expect(() => tunnelConfig({ ...base, tunnelId: "abcdefgh", appPort: 0 })).toThrow(/porta/);
  });
});

describe("shop input", () => {
  it("normalizes a valid shop and owner", () => {
    expect(validateShopInput({ slug: " Barbearia-Do-Ze ", name: " Barbearia do Zé ", owner: " Dono.Ze " })).toEqual({
      slug: "barbearia-do-ze",
      name: "Barbearia do Zé",
      owner: "dono.ze",
    });
  });

  it("refuses reserved slugs and malformed owners", () => {
    expect(() => validateShopInput({ slug: "painel", name: "X", owner: "dono" })).toThrow(/reservado/);
    expect(() => validateShopInput({ slug: "ok", name: "X", owner: "a" })).toThrow(/owner/);
    expect(() => validateShopInput({ slug: "-ok", name: "X", owner: "dono" })).toThrow(/slug/);
    expect(() => validateShopInput({ slug: "ok", name: "", owner: "dono" })).toThrow(/name/);
  });
});

describe("licence file", () => {
  function tokenFor(payload: Record<string, unknown>) {
    const { publicKey, privateKey } = generateKeyPairSync("ed25519");
    const segment = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
    const signature = sign(null, Buffer.from(segment, "utf8"), privateKey).toString("base64url");
    return {
      token: `bwlic1.${segment}.${signature}`,
      publicKey: publicKey.export({ format: "der", type: "spki" }).toString("base64url"),
    };
  }

  const payload = {
    v: 1,
    licenseId: "6f1a9d0e-1b1c-4f1e-9a9b-2b8f3c5d7e9a",
    shopSlug: "barbearia-do-ze",
    plan: "base",
    issuedAt: "2026-12-01T00:00:00.000Z",
    validUntil: "2026-12-31T00:00:00.000Z",
    graceDays: 15,
  };

  it("accepts a signature made with the matching private key", () => {
    const { token, publicKey } = tokenFor(payload);
    expect(verifyLicenseToken({ token, publicKey })).toMatchObject({ shopSlug: "barbearia-do-ze" });
  });

  it("refuses another key, a changed payload and a malformed token", () => {
    const { token } = tokenFor(payload);
    const other = tokenFor(payload);
    expect(() => verifyLicenseToken({ token, publicKey: other.publicKey })).toThrow(/assinatura/);
    expect(() => verifyLicenseToken({ token: token.replace(/\.$/, "x"), publicKey: other.publicKey })).toThrow();
    expect(() => verifyLicenseToken({ token: "abc", publicKey: other.publicKey })).toThrow(/formato/);
  });
});
