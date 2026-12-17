import { spawn, type ChildProcess } from "node:child_process";
import { request } from "node:http";

import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";

import { resolveTestDatabaseUrl } from "../integration/test-database";
import { E2E_PORT, E2E_ROOT_DOMAIN } from "./global-setup";
import type { HttpResult } from "./http";

/**
 * T11 "SEO essencial" over HTTP, on the same production build: the main
 * server (APP_ENV unset = local) and a second `next start` with
 * APP_ENV=production + SITE_INDEXING=allow, to prove the indexable policy
 * and that private pages stay noindex there too.
 */
const PRODUCTION_PORT = 3198;
const A = "a.barbearia.test";
const B = "b.barbearia.test";
const P = E2E_ROOT_DOMAIN;
const NAME_A = "Barbearia A (fictícia)";
const NAME_B = "Barbearia B (fictícia)";

function get(path: string, headers: Record<string, string>, port = E2E_PORT): Promise<HttpResult> {
  return new Promise((resolve, reject) => {
    const req = request({ host: "localhost", port, path, method: "GET", headers }, (res) => {
      let body = "";
      res.setEncoding("utf8");
      res.on("data", (chunk: string) => (body += chunk));
      res.on("end", () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body }));
    });
    req.on("error", reject);
    req.end();
  });
}

const titleOf = (html: string) => /<title>([^<]*)<\/title>/.exec(html)?.[1];
const canonicalOf = (html: string) => /<link rel="canonical" href="([^"]*)"/.exec(html)?.[1];
const robotsMetaOf = (html: string) => [...html.matchAll(/<meta name="robots" content="([^"]*)"/g)].map((match) => match[1]);
const decode = (text: string | undefined) => text?.replace(/&amp;/g, "&");

describe("metadata and indexing on the local environment (noindex everywhere)", () => {
  it.each([
    [A, NAME_A, NAME_B],
    [B, NAME_B, NAME_A],
  ])("%s home: own title, canonical with its own host, noindex meta and headers", async (host, own, other) => {
    const res = await get("/", { host });
    expect(res.status).toBe(200);
    expect(titleOf(res.body)).toBe(own);
    expect(canonicalOf(res.body)).toBe(`http://${host}/`);
    expect(robotsMetaOf(res.body)).toEqual(["noindex, nofollow"]);
    expect(res.headers["x-robots-tag"]).toBe("noindex, nofollow");
    expect(res.headers["x-app-env"]).toBe("local");
    expect(res.body).toMatch(/<meta name="description" content="[^"]*Conteúdo fictício de demonstração/);
    expect(res.body).not.toContain(other);
  });

  it("platform home: platform title and canonical; www folds into the root", async () => {
    for (const host of [P, `www.${P}`]) {
      const res = await get("/", { host });
      expect(res.status, host).toBe(200);
      expect(titleOf(res.body)).toBe("Barbearia Web");
      expect(canonicalOf(res.body)).toBe(`http://${P}/`);
      expect(robotsMetaOf(res.body)).toEqual(["noindex, nofollow"]);
      expect(res.headers["x-robots-tag"]).toBe("noindex, nofollow");
      expect(res.headers["x-app-env"]).toBe("local");
    }
  });

  it("the canonical keeps the port the browser used", async () => {
    expect(canonicalOf((await get("/", { host: `${A}:${E2E_PORT}` })).body)).toBe(`http://${A}:${E2E_PORT}/`);
    expect(canonicalOf((await get("/", { host: `${P}:${E2E_PORT}` })).body)).toBe(`http://${P}:${E2E_PORT}/`);
  });

  it("catalog and haircut pages: titles and canonicals of the trusted host", async () => {
    const catalog = await get("/cortes?categoria=degrade&x=1", { host: A });
    expect(titleOf(catalog.body)).toBe(`${NAME_A} — Cortes: Degradê`);
    expect(decode(canonicalOf(catalog.body))).toBe(`http://${A}/cortes?categoria=degrade`);
    const detail = await get("/cortes/degrade-navalhado", { host: A });
    expect(titleOf(detail.body)).toBe(`Degradê Navalhado A — ${NAME_A}`);
    expect(canonicalOf(detail.body)).toBe(`http://${A}/cortes/degrade-navalhado`);
    expect(detail.body).toContain('<meta name="description" content="Laterais bem baixas com acabamento na navalha.');
  });

  it("forged X-Forwarded-Host / Proto do not change title or canonical", async () => {
    const forged = { "x-forwarded-host": B, "x-forwarded-proto": "https", "x-forwarded-port": "8443", forwarded: `host=${B}` };
    for (const [host, path, canonical] of [
      [A, "/", `http://${A}/`],
      [P, "/", `http://${P}/`],
      [A, "/cortes", `http://${A}/cortes`],
    ] as const) {
      const res = await get(path, { host, ...forged });
      expect(canonicalOf(res.body), `${host}${path}`).toBe(canonical);
      // The platform page links the demo shops outside production (T11), so only shop hosts are checked for B's name.
      if (host !== P) expect(res.body).not.toContain(NAME_B);
      expect(res.body).not.toMatch(/id="nome-barbearia"[^>]*>Barbearia B/);
    }
  });

  it("reloading and alternating hosts give the same metadata", async () => {
    const first = await get("/", { host: A });
    await get("/", { host: B });
    const second = await get("/", { host: A });
    for (const read of [titleOf, canonicalOf, robotsMetaOf]) expect(read(second.body)).toEqual(read(first.body));
  });

  it("private pages: noindex meta and header, even on GET without a session", async () => {
    for (const path of ["/entrar", "/definir-senha"]) {
      const res = await get(path, { host: A });
      expect(res.status, path).toBe(200);
      expect(robotsMetaOf(res.body), path).toEqual(["noindex, nofollow"]);
      expect(canonicalOf(res.body), path).toBeUndefined();
      expect(res.headers["x-robots-tag"], path).toBe("noindex, nofollow");
    }
    const panel = await get("/painel", { host: A });
    expect(panel.status).toBe(303);
    expect(panel.headers["x-robots-tag"]).toBe("noindex, nofollow");
    expect((await get("/api/fila", { host: A })).headers["x-robots-tag"]).toBe("noindex, nofollow");
  });

  it("robots.txt per host blocks everything", async () => {
    for (const host of [P, `www.${P}`, A, B]) {
      const res = await get("/robots.txt", { host });
      expect(res.status, host).toBe(200);
      expect(res.headers["content-type"]).toMatch(/^text\/plain/);
      expect(res.body).toBe("User-agent: *\nDisallow: /\n");
    }
    expect((await get("/robots.txt", { host: "c.barbearia.test" })).status).toBe(404);
    expect((await get("/robots.txt", { host: "evil.tld" })).status).toBe(404);
  });
});

describe("real 404s where search engines need them", () => {
  it("P-T05: unknown, draft, malformed or other shop's haircut → 404 before streaming", async () => {
    for (const [host, path] of [
      [A, "/cortes/nao-existe"],
      [A, "/cortes/rascunho-secreto"],
      [A, "/cortes/barba-completa"],
      [B, "/cortes/degrade-navalhado"],
      [A, "/cortes/Degrade-Navalhado"],
      [A, "/cortes/%3Cscript%3E"],
    ] as const) {
      const res = await get(path, { host });
      expect(res.status, `${host}${path}`).toBe(404);
      expect(res.headers["cache-control"]).toBe("no-store");
      expect(res.body).not.toMatch(/Rascunho Secreto|Barba Completa B|Degradê Navalhado A/);
    }
    expect((await get("/cortes/barba-completa", { host: B })).status).toBe(200);
  });

  it("P-T07: unknown platform paths → 404; the platform page and robots.txt still answer", async () => {
    for (const path of ["/nao-existe", "/cortes", "/entrar", "/painel", "/api/fila", "/sitemap.xml"]) {
      const res = await get(path, { host: P });
      expect(res.status, path).toBe(404);
      expect(res.headers["x-robots-tag"]).toBe("noindex, nofollow");
    }
    expect((await get("/", { host: P })).status).toBe(200);
    // RSC request (navigation/prefetch) to "/": Next answers it as on a shop host (307 for a bad
    // cache-busting value), never the proxy's 404.
    const rsc = await get("/?_rsc=abc", { host: P, rsc: "1" });
    expect(rsc.status).not.toBe(404);
    expect(rsc.status).toBe((await get("/?_rsc=abc", { host: A, rsc: "1" })).status);
    expect((await get("/favicon.ico", { host: P })).status).toBe(200);
  });

  it("existing shop routes keep answering 200", async () => {
    for (const path of ["/", "/cortes", "/cortes?categoria=degrade", "/cortes/degrade-navalhado", "/entrar", "/definir-senha", "/api/fila"]) {
      expect((await get(path, { host: A })).status, path).toBe(200);
    }
  });
});

describe("production + SITE_INDEXING=allow (second server, same build)", () => {
  let server: ChildProcess | undefined;

  beforeAll(async () => {
    // Through node itself: the .bin shim is not executable as such on Windows.
    server = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(PRODUCTION_PORT), "-H", "localhost"], {
      env: {
        ...process.env,
        NODE_ENV: "production",
        DATABASE_URL: resolveTestDatabaseUrl(),
        PLATFORM_ROOT_DOMAIN: E2E_ROOT_DOMAIN,
        APP_ENV: "production",
        SITE_INDEXING: "allow",
        MEDIA_STORAGE: "local",
        MEDIA_LOCAL_DIR: inject("mediaDir"),
        MEDIA_LOCAL_SIGNING_SECRET: inject("mediaSecret"),
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    await waitForReady(server);
  }, 40_000);

  afterAll(() => {
    server?.kill("SIGTERM");
  });

  const prod = (path: string, host: string) => get(path, { host }, PRODUCTION_PORT);

  it("public pages are indexable: index meta, https canonical, no X-Robots-Tag", async () => {
    for (const [host, path, canonical] of [
      [A, "/", `https://${A}/`],
      [P, "/", `https://${P}/`],
      [A, "/cortes", `https://${A}/cortes`],
    ] as const) {
      const res = await prod(path, host);
      expect(res.status, `${host}${path}`).toBe(200);
      expect(robotsMetaOf(res.body)).toEqual(["index, follow"]);
      expect(canonicalOf(res.body)).toBe(canonical);
      expect(res.headers["x-robots-tag"]).toBeUndefined();
      expect(res.headers["x-app-env"]).toBe("production");
    }
  });

  it("private pages stay noindex, nofollow", async () => {
    for (const path of ["/entrar", "/definir-senha"]) {
      const res = await prod(path, A);
      expect(robotsMetaOf(res.body), path).toEqual(["noindex, nofollow"]);
      expect(res.headers["x-robots-tag"], path).toBe("noindex, nofollow");
    }
    expect((await prod("/painel", A)).headers["x-robots-tag"]).toBe("noindex, nofollow");
    expect((await prod("/api/fila", A)).headers["x-robots-tag"]).toBe("noindex, nofollow");
  });

  it("robots.txt allows public pages and disallows the private areas, without sitemap", async () => {
    for (const host of [P, A]) {
      const res = await prod("/robots.txt", host);
      expect(res.body).toContain("Allow: /\n");
      for (const line of ["Disallow: /painel", "Disallow: /entrar", "Disallow: /definir-senha", "Disallow: /api/"]) expect(res.body).toContain(line);
      expect(res.body).not.toMatch(/sitemap/i);
    }
  });
});

function waitForReady(child: ChildProcess): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("second next start did not become ready")), 30_000);
    let output = "";
    child.stdout?.on("data", (chunk: Buffer) => {
      output += chunk.toString();
      if (/Ready in|ready started/i.test(output)) {
        clearTimeout(timer);
        resolve();
      }
    });
    child.stderr?.on("data", (chunk: Buffer) => (output += chunk.toString()));
    child.on("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`second next start exited with ${code}`));
    });
  });
}
