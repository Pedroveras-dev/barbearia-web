import { Pool } from "pg";
import { afterAll, describe, expect, it } from "vitest";

import { resolveTestDatabaseUrl } from "../integration/test-database";
import { get } from "./http";

const A = "a.barbearia.test";
const B = "b.barbearia.test";
const PRIMARY_A = "--bw-primary:#E2A65B";
const PRIMARY_B = "--bw-primary:#1D6A4C";
const pool = new Pool({ connectionString: resolveTestDatabaseUrl(), max: 1 });

afterAll(async () => {
  await pool.end();
});

describe("per-shop identity over HTTP (same production build)", () => {
  it("A and B render different themes and content, alternating hosts without mixing", async () => {
    for (const [host, own, other, tagline] of [
      [A, PRIMARY_A, PRIMARY_B, "Corte clássico"],
      [B, PRIMARY_B, PRIMARY_A, "Degradê"],
      [A, PRIMARY_A, PRIMARY_B, "Corte clássico"],
      [B, PRIMARY_B, PRIMARY_A, "Degradê"],
    ] as const) {
      const res = await get("/", { host });
      expect(res.status).toBe(200);
      expect(res.body).toContain(own);
      expect(res.body).not.toContain(other);
      expect(res.body).toContain(tagline);
    }
  });

  it("login and set-password pages use the shop's own theme", async () => {
    for (const path of ["/entrar", "/definir-senha"]) {
      expect((await get(path, { host: A })).body).toContain(PRIMARY_A);
      expect((await get(path, { host: B })).body).toContain(PRIMARY_B);
    }
  });

  it("changing A's stored theme changes A only", async () => {
    const original = await pool.query("SELECT theme FROM shop_branding WHERE shop_id = (SELECT id FROM shops WHERE slug = 'a')");
    const theme = original.rows[0].theme;
    try {
      await pool.query(
        "UPDATE shop_branding SET theme = $1 WHERE shop_id = (SELECT id FROM shops WHERE slug = 'a')",
        [{ ...theme, colors: { ...theme.colors, primary: "#F0B870" } }],
      );
      expect((await get("/", { host: A })).body).toContain("--bw-primary:#F0B870");
      const b = (await get("/", { host: B })).body;
      expect(b).toContain(PRIMARY_B);
      expect(b).not.toContain("#F0B870");
    } finally {
      await pool.query("UPDATE shop_branding SET theme = $1 WHERE shop_id = (SELECT id FROM shops WHERE slug = 'a')", [theme]);
    }
  });

  it("a broken stored theme falls back to the default palette and never injects CSS or markup", async () => {
    const res = await get("/", { host: "quebrada.barbearia.test" });
    expect(res.status).toBe(200);
    expect(res.body).toContain("--bw-primary:#2B4C7E");
    expect(res.body).not.toContain("display:none");
    expect(res.body).not.toContain("<script>alert(1)</script>");
    expect(res.body).toContain("&lt;script&gt;alert(1)&lt;/script&gt;");
  });

  it("the platform host keeps the neutral default theme", async () => {
    const res = await get("/", { host: "barbearia.test" });
    expect(res.body).not.toContain(PRIMARY_A);
    expect(res.body).not.toContain(PRIMARY_B);
  });
});
