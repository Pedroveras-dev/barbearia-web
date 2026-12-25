import { readFileSync } from "node:fs";

import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { loadShopInfo as loadShopInfoOrNull } from "@/features/branding/server/shop-info";
import { getDb } from "@/server/db/client";
import { setShopBranding } from "@/server/platform/branding";
import { setQueueSettings } from "@/server/platform/queue-settings";

import { shopWithOwner, T0 } from "./auth-fixtures";

/** The loader answers null only when the public read is refused (busy/unavailable), which these tests never cause. */
async function loadShopInfo(...args: Parameters<typeof loadShopInfoOrNull>) {
  const info = await loadShopInfoOrNull(...args);
  if (!info) throw new Error("shop info unavailable");
  return info;
}

const theme = (slug: string) => JSON.parse(readFileSync(`scripts/themes/${slug}.json`, "utf8"));
const preset = (name: string) => JSON.parse(readFileSync(`scripts/queue/${name}.json`, "utf8"));

// Fictitious numbers used only inside the disposable test database.
const A_CONTACT = { whatsapp: "5585900000001", phone: "558530000001" };
const B_CONTACT = { whatsapp: "5585900000002" };

async function configure(slug: "a" | "b", contact: Record<string, string>, queue: string) {
  const shop = await shopWithOwner(slug);
  const data = theme(`barbearia-${slug}`);
  data.content = { ...data.content, ...contact };
  expect((await setShopBranding({ slug, data, operator: "teste" }, T0)).ok).toBe(true);
  expect((await setQueueSettings({ slug, data: preset(queue), operator: "teste" }, T0)).ok).toBe(true);
  return shop;
}

describe("public shop info (real PostgreSQL)", () => {
  it("A and B each read only their own address, contact and hours", async () => {
    const a = await configure("a", A_CONTACT, "comercial");
    const b = await configure("b", B_CONTACT, "sempre-aberta");

    const infoA = await loadShopInfo(a.id);
    const infoB = await loadShopInfo(b.id);

    expect(infoA.address).toMatch(/Bairro fictício A/);
    expect(infoA.demo).toBe(true);
    expect(infoA.contacts.map((c) => c.href)).toEqual(["https://wa.me/5585900000001", "tel:+558530000001"]);
    expect(infoA.hours?.find((d) => d.day === "mon")?.text).toBe("09:00 às 12:00 e 13:00 às 19:00");
    expect(infoA.hours?.find((d) => d.day === "sun")?.text).toBe("Fechado");

    expect(infoB.address).toMatch(/Bairro fictício B/);
    expect(infoB.contacts.map((c) => c.href)).toEqual(["https://wa.me/5585900000002"]);
    expect(infoB.hours?.every((d) => d.text === "Aberto 24 horas")).toBe(true);
  });

  it("a shop with nothing configured shows nothing, even when another shop is fully configured", async () => {
    const a = await shopWithOwner("a");
    await configure("b", B_CONTACT, "sempre-aberta");

    expect(await loadShopInfo(a.id)).toEqual({ address: null, contacts: [], hours: null, schedule: null, demo: false });
  });

  it("changing B's info and hours does not change A's", async () => {
    const a = await configure("a", A_CONTACT, "comercial");
    await configure("b", B_CONTACT, "sempre-aberta");
    const before = await loadShopInfo(a.id);

    const changed = theme("barbearia-b");
    changed.content = { ...changed.content, address: "Outro endereço fictício B", phone: "558530000009" };
    expect((await setShopBranding({ slug: "b", data: changed, operator: "teste" }, T0)).ok).toBe(true);
    expect((await setQueueSettings({ slug: "b", data: preset("fechada"), operator: "teste" }, T0)).ok).toBe(true);

    expect(await loadShopInfo(a.id)).toEqual(before);
  });

  it("invalid stored hours and contact are dropped on read, never shown", async () => {
    const a = await configure("a", A_CONTACT, "comercial");
    await getDb().execute(sql`
      update queue_settings set config = ${JSON.stringify({ version: 1, fullThresholdMinutes: 60, hours: { mon: [["25:00", "26:00"]] } })}::jsonb
      where shop_id = ${a.id}`);
    await getDb().execute(sql`
      update shop_branding set content = content || ${JSON.stringify({ whatsapp: "javascript:alert(1)", phone: "123" })}::jsonb
      where shop_id = ${a.id}`);

    const info = await loadShopInfo(a.id);
    expect(info.hours).toBeNull();
    expect(info.contacts).toEqual([]);
    expect(info.address).toMatch(/Bairro fictício A/);
  });
});
