import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { saveOpeningHours, saveShopProfile, type ProfileInput } from "@/server/branding/owner-edit";
import { getDb } from "@/server/db/client";
import { tenantDb } from "@/server/db/tenant";
import { resolveQueueSettings, type WeeklyHours } from "@/server/queue/opening-hours";

import { agendaShop, NOW } from "./booking-fixtures";

const PROFILE: ProfileInput = {
  tagline: "Corte e barba no capricho",
  about: "Desde 2010 no bairro.",
  neighborhood: "Centro",
  address: "Rua Fictícia, 100 — Centro, Fortaleza – CE",
  whatsapp: "(85) 98888-7777",
  phone: "",
};
const HOURS = { sun: [], mon: [["09:00", "12:00"], ["13:00", "19:00"]], tue: [["09:00", "19:00"]], wed: [], thu: [], fri: [], sat: [["08:00", "14:00"]] } as WeeklyHours;

describe("owner edits the shop's public data in the panel (Jp, 17/12)", () => {
  it("saves text and contacts normalized; B is untouched; audited as the owner", async () => {
    const a = await agendaShop("a");
    const b = await agendaShop("b");
    await saveShopProfile(b.owner, { ...PROFILE, tagline: "Texto de B" }, NOW);
    expect(await saveShopProfile(a.owner, PROFILE, NOW)).toEqual({ ok: true, data: null });
    expect((await tenantDb(a.id).branding.get())?.content).toEqual({
      tagline: "Corte e barba no capricho",
      about: "Desde 2010 no bairro.",
      neighborhood: "Centro",
      address: "Rua Fictícia, 100 — Centro, Fortaleza – CE",
      whatsapp: "5585988887777",
    });
    expect((await tenantDb(b.id).branding.get())?.content).toMatchObject({ tagline: "Texto de B" });
    const audit = await getDb().execute<{ actor_user_id: string }>(sql`select actor_user_id from audit_events where shop_id = ${a.id} and action = 'shop.content_updated'`);
    expect(audit.rows).toEqual([{ actor_user_id: a.owner.userId }]);
  });

  it("an empty field removes the value; the theme and the demo mark stay", async () => {
    const a = await agendaShop("a");
    await getDb().execute(sql`insert into shop_branding (shop_id, theme, content) values (${a.id}, '{"primary":"#123456"}'::jsonb, '{"demo":true,"phone":"558533334444"}'::jsonb)`);
    await saveShopProfile(a.owner, { ...PROFILE, whatsapp: "" }, NOW);
    const row = await tenantDb(a.id).branding.get();
    expect(row?.theme).toEqual({ primary: "#123456" });
    expect(row?.content).toMatchObject({ demo: true });
    expect(row?.content).not.toHaveProperty("phone");
    expect(row?.content).not.toHaveProperty("whatsapp");
  });

  it("refuses an invalid phone or a long text without writing anything", async () => {
    const a = await agendaShop("a");
    const phone = await saveShopProfile(a.owner, { ...PROFILE, whatsapp: "123" }, NOW);
    expect(phone.ok === false && phone.error.code).toBe("invalid_input");
    const long = await saveShopProfile(a.owner, { ...PROFILE, tagline: "x".repeat(121) }, NOW);
    expect(long.ok === false && long.error.message).toContain("Frase de apresentação");
    expect(await tenantDb(a.id).branding.get()).toBeNull();
  });

  it("a barber, or a deactivated owner, cannot edit", async () => {
    const a = await agendaShop("a");
    expect((await saveShopProfile(a.barber, PROFILE, NOW)).ok).toBe(false);
    expect((await saveOpeningHours(a.barber, { hours: HOURS, fullThresholdMinutes: 60 }, NOW)).ok).toBe(false);
    await getDb().execute(sql`update users set role = 'owner' where id = ${a.barber.userId}`);
    await getDb().execute(sql`update users set active = false where id = ${a.owner.userId}`);
    expect((await saveShopProfile(a.owner, PROFILE, NOW)).ok).toBe(false);
    expect(await tenantDb(a.id).branding.get()).toBeNull();
  });

  it("opening hours and threshold: saved for A only; overlaps refused", async () => {
    const a = await agendaShop("a");
    const b = await agendaShop("b");
    expect((await saveOpeningHours(a.owner, { hours: HOURS, fullThresholdMinutes: 45 }, NOW)).ok).toBe(true);
    expect(resolveQueueSettings(await tenantDb(a.id).queue.getSettings())).toMatchObject({ fullThresholdMinutes: 45, hours: { tue: [["09:00", "19:00"]] } });
    expect(await tenantDb(b.id).queue.getSettings()).toBeNull();
    const overlap = { ...HOURS, mon: [["09:00", "12:00"], ["11:00", "13:00"]] } as WeeklyHours;
    expect((await saveOpeningHours(a.owner, { hours: overlap, fullThresholdMinutes: 45 }, NOW)).ok).toBe(false);
    expect((await saveOpeningHours(a.owner, { hours: HOURS, fullThresholdMinutes: 0 }, NOW)).ok).toBe(false);
    expect(resolveQueueSettings(await tenantDb(a.id).queue.getSettings())?.fullThresholdMinutes).toBe(45);
  });
});
