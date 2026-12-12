import { generateKeyPairSync, sign } from "node:crypto";

import { describe, expect, it } from "vitest";

import { applyEnvFile, loadAppEnv, parseEnvFile } from "../../scripts/local/lib/env-file.mjs";
import { verifyLicenseToken } from "../../scripts/local/lib/license-file.mjs";
import { systemdUnits, windowsPlan, windowsTaskFileBytes, windowsTaskXml } from "../../scripts/local/lib/service-plan.mjs";
import { RESERVED_SLUGS, validateShopInput } from "../../scripts/local/shop.mjs";
import { normalizeUsername } from "@/server/auth/credentials";
import { RESERVED_SHOP_SLUGS } from "@/server/platform/shop-input";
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

  const windows = { ...paths, appDir: "C:\\Barbearia Web", tasksDir: "C:\\Barbearia Web\\data\\tasks" };

  it("creates three Windows tasks from XML files, without a shell", () => {
    const plan = windowsPlan(windows);
    expect(plan.tasks.map((task) => task.name)).toEqual(["BarbeariaWeb", "BarbeariaWebWatchdog", "BarbeariaWebBackup"]);
    const app = plan.tasks[0];
    expect(app.xmlFile).toBe("C:\\Barbearia Web\\data\\tasks\\BarbeariaWeb.xml");
    expect(app.create).toEqual({ command: "schtasks.exe", args: ["/Create", "/TN", "BarbeariaWeb", "/XML", app.xmlFile, "/F"] });
    expect(app.xml).toContain("<BootTrigger><Enabled>true</Enabled><Delay>PT1M</Delay></BootTrigger>");
    expect(app.xml).toContain("<Command>C:\\Program Files\\nodejs\\node.exe</Command>");
    expect(app.xml).toContain("<Arguments>&quot;C:\\Barbearia Web\\tools\\start.mjs&quot;</Arguments>");
    expect(app.xml).toContain("<UserId>S-1-5-18</UserId>");
    expect(plan.tasks[1].xml).toContain("<Interval>PT5M</Interval>");
    expect(plan.tasks[2].xml).toContain("<StartBoundary>2026-01-01T03:00:00</StartBoundary>");
    expect(plan.tasks[2].xml).toContain("backup.mjs&quot; --keep 30</Arguments>");
  });

  it("keeps the app running on battery and without the 72-hour limit", () => {
    const [app, watchdog, backup] = windowsPlan(windows).tasks;
    for (const task of [app, watchdog, backup]) {
      expect(task.xml).toContain("<DisallowStartIfOnBatteries>false</DisallowStartIfOnBatteries>");
      expect(task.xml).toContain("<StopIfGoingOnBatteries>false</StopIfGoingOnBatteries>");
      expect(task.xml).toContain("<MultipleInstancesPolicy>IgnoreNew</MultipleInstancesPolicy>");
    }
    expect(app.xml).toContain("<ExecutionTimeLimit>PT0S</ExecutionTimeLimit>");
    expect(app.xml).toContain("<RestartOnFailure>");
    expect(watchdog.xml).toContain("<ExecutionTimeLimit>PT4M</ExecutionTimeLimit>");
    expect(backup.xml).not.toContain("<RestartOnFailure>");
  });

  it("escapes XML in paths and writes UTF-16 with a byte order mark", () => {
    const xml = windowsTaskXml({
      description: "A & B",
      trigger: "boot",
      nodeExe: "C:\\<node>\\node.exe",
      script: "C:\\x\\start.mjs",
      workingDirectory: "C:\\x",
      timeLimit: "PT0S",
    });
    expect(xml).toContain("<Description>A &amp; B</Description>");
    expect(xml).toContain("<Command>C:\\&lt;node&gt;\\node.exe</Command>");
    const bytes = windowsTaskFileBytes(xml);
    expect([...bytes.subarray(0, 2)]).toEqual([0xff, 0xfe]);
    expect(bytes.subarray(2).toString("utf16le")).toBe(xml);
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
    expect(text).toContain("- hostname: barbearia.com\n    service: http://localhost:3000");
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

  // The packaged tool cannot import the TypeScript rules, so it keeps a copy:
  // these tests fail as soon as the copy drifts from the platform's.
  it("reserves exactly the slugs the platform reserves", () => {
    expect([...RESERVED_SLUGS].sort()).toEqual([...RESERVED_SHOP_SLUGS].sort());
  });

  it("accepts and normalizes usernames exactly like the platform", () => {
    for (const raw of ["dono", " Dono.Ze ", "ab", "abc", "a".repeat(32), "a".repeat(33), "-dono", "dono-", "do no", "ＤＯＮＯ", "dono_1"]) {
      const platform = normalizeUsername(raw);
      if (platform === null) {
        expect(() => validateShopInput({ slug: "ok", name: "X", owner: raw }), raw).toThrow(/owner/);
      } else {
        expect(validateShopInput({ slug: "ok", name: "X", owner: raw }).owner, raw).toBe(platform);
      }
    }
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
