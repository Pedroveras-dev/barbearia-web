import { readFileSync } from "node:fs";

import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { getDb } from "@/server/db/client";
import { tenantDb } from "@/server/db/tenant";
import { setShopBranding } from "@/server/platform/branding";

import { shopWithOwner, T0 } from "./auth-fixtures";

const demo = (slug: string) => JSON.parse(readFileSync(`scripts/themes/${slug}.json`, "utf8"));

describe("branding per shop (real PostgreSQL)", () => {
  it("each shop reads only its own identity", async () => {
    const a = await shopWithOwner("a");
    const b = await shopWithOwner("b");
    expect((await setShopBranding({ slug: "a", data: demo("barbearia-a"), operator: "teste" }, T0)).ok).toBe(true);
    expect((await setShopBranding({ slug: "b", data: demo("barbearia-b"), operator: "teste" }, T0)).ok).toBe(true);

    const fromA = await tenantDb(a.id).branding.get();
    const fromB = await tenantDb(b.id).branding.get();
    expect(fromA?.theme).toMatchObject({ mode: "dark", colors: { primary: "#E2A65B" } });
    expect(fromB?.theme).toMatchObject({ mode: "light", colors: { primary: "#1D6A4C" } });
  });

  it("changing A's configuration does not touch B", async () => {
    await shopWithOwner("a");
    const b = await shopWithOwner("b");
    await setShopBranding({ slug: "b", data: demo("barbearia-b"), operator: "teste" }, T0);
    const before = await tenantDb(b.id).branding.get();

    const changed = demo("barbearia-a");
    changed.theme.colors.primary = "#F0B870";
    await setShopBranding({ slug: "a", data: changed, operator: "teste" }, T0);
    await setShopBranding({ slug: "a", data: demo("barbearia-a"), operator: "teste" }, T0);

    expect(await tenantDb(b.id).branding.get()).toEqual(before);
  });

  it("a shop without a row has no branding (the UI then uses the default theme)", async () => {
    const a = await shopWithOwner("a");
    expect(await tenantDb(a.id).branding.get()).toBeNull();
  });

  it("rejects invalid operator input without writing anything", async () => {
    await shopWithOwner("a");
    const bad = demo("barbearia-a");
    bad.theme.colors.text = "#222D3B";
    bad.content.tagline = "x".repeat(300);
    const result = await setShopBranding({ slug: "a", data: { ...bad, css: "body{}" }, operator: "teste" }, T0);
    expect(result.ok).toBe(false);
    expect(result.error?.message).toMatch(/unknown:css/);
    expect(result.error?.message).toMatch(/contrast:text\/background/);
    expect(result.error?.message).toMatch(/content\.tagline/);
    const rows = await getDb().execute(sql`select count(*)::int as n from shop_branding`);
    expect(rows.rows[0]).toEqual({ n: 0 });
  });

  it("audits who changed the identity", async () => {
    await shopWithOwner("a");
    await setShopBranding({ slug: "a", data: demo("barbearia-a"), operator: "Operadora Teste" }, T0);
    const audit = await getDb().execute(sql`select actor_label from audit_events where action = 'shop.branding_updated'`);
    expect(audit.rows).toEqual([{ actor_label: "Operadora Teste" }]);
  });
});
