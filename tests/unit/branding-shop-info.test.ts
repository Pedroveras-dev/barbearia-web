import { describe, expect, it } from "vitest";

import { contactLinks, formatWeeklyHours } from "@/features/branding/shop-info";
import { formatBrPhone } from "@/lib/br-phone";
import type { WeeklyHours } from "@/server/queue/opening-hours";

const closedWeek: WeeklyHours = { sun: [], mon: [], tue: [], wed: [], thu: [], fri: [], sat: [] };

describe("formatBrPhone", () => {
  it("formats mobile (9 digits) and landline (8 digits) numbers without the country code", () => {
    expect(formatBrPhone("5585988887777")).toBe("(85) 98888-7777");
    expect(formatBrPhone("558533334444")).toBe("(85) 3333-4444");
  });

  it("returns null for anything that is not Brazilian E.164 digits", () => {
    for (const value of ["", "85988887777", "+5585988887777", "5505988887777", "55859888877771", "55 85 98888-7777"]) {
      expect(formatBrPhone(value)).toBeNull();
    }
  });
});

describe("contactLinks", () => {
  it("builds a wa.me link for WhatsApp and a tel: link for the phone", () => {
    expect(contactLinks({ whatsapp: "5585988887777", phone: "558533334444" })).toEqual([
      { kind: "whatsapp", label: "WhatsApp", display: "(85) 98888-7777", href: "https://wa.me/5585988887777" },
      { kind: "phone", label: "Telefone", display: "(85) 3333-4444", href: "tel:+558533334444" },
    ]);
  });

  it("shows nothing when the shop configured no contact, and ignores malformed values", () => {
    expect(contactLinks({})).toEqual([]);
    expect(contactLinks({ whatsapp: "javascript:alert(1)", phone: "123" })).toEqual([]);
  });
});

describe("formatWeeklyHours (pt-BR, Monday first)", () => {
  it("lists every day from Monday to Sunday, with Fechado for empty days", () => {
    const days = formatWeeklyHours({ ...closedWeek, mon: [["09:00", "12:00"], ["13:00", "19:00"]], sat: [["09:00", "14:00"]] });
    expect(days.map((d) => d.label)).toEqual(["Segunda-feira", "Terça-feira", "Quarta-feira", "Quinta-feira", "Sexta-feira", "Sábado", "Domingo"]);
    expect(days[0]).toEqual({ day: "mon", label: "Segunda-feira", text: "09:00 às 12:00 e 13:00 às 19:00" });
    expect(days[1]?.text).toBe("Fechado");
    expect(days[5]?.text).toBe("09:00 às 14:00");
    expect(days[6]?.text).toBe("Fechado");
  });

  it("sorts intervals and joins three or more with commas", () => {
    const [mon] = formatWeeklyHours({ ...closedWeek, mon: [["18:00", "20:00"], ["08:00", "10:00"], ["12:00", "14:00"]] });
    expect(mon?.text).toBe("08:00 às 10:00, 12:00 às 14:00 e 18:00 às 20:00");
  });

  it("describes the whole day, midnight and overnight intervals", () => {
    const days = formatWeeklyHours({
      ...closedWeek,
      mon: [["00:00", "24:00"]],
      tue: [["18:00", "24:00"]],
      wed: [["20:00", "00:00"]],
      fri: [["22:00", "02:00"]],
    });
    expect(days[0]?.text).toBe("Aberto 24 horas");
    expect(days[1]?.text).toBe("18:00 à meia-noite");
    expect(days[2]?.text).toBe("20:00 à meia-noite");
    expect(days[4]?.text).toBe("22:00 às 02:00 do dia seguinte");
  });
});
