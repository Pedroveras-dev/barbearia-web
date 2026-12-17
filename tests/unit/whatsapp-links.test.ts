import { describe, expect, it } from "vitest";

import { bookingNoticeMessage, shareBookingMessage, staffBookingMessage, walkInMessage, whatsappLink } from "@/lib/whatsapp";

describe("WhatsApp links opened by a person (wa.me)", () => {
  it("chat with a number, text encoded", () => {
    expect(whatsappLink("5585988887777", "Olá & até já?")).toBe("https://wa.me/5585988887777?text=Ol%C3%A1%20%26%20at%C3%A9%20j%C3%A1%3F");
  });

  it("without a number the person chooses the contact", () => {
    expect(whatsappLink(null, "oi")).toBe("https://wa.me/?text=oi");
  });

  it("never builds a link from a malformed number (no injection into the URL)", () => {
    for (const bad of ["85988887777", "5585988887777/../x", "+5585988887777", "5585988887777?text=x", ""]) expect(whatsappLink(bad, "oi")).toBeNull();
  });

  it("long texts are cut", () => {
    const link = whatsappLink(null, "a".repeat(5000))!;
    expect(decodeURIComponent(link.split("text=")[1]!)).toHaveLength(1000);
  });

  it("messages in pt-BR; the customer's notice never carries the private link", () => {
    expect(walkInMessage("Barbearia C")).toContain("Barbearia C");
    const notice = bookingNoticeMessage({ shopName: "Barbearia C", when: "segunda, 15 de dezembro, às 10:00", service: "Corte", barber: "Ana", customerName: "João" });
    expect(notice).toBe("Olá, Barbearia C! Aqui é João. Fiz uma reserva pelo site: Corte com Ana, segunda, 15 de dezembro, às 10:00.");
    expect(notice).not.toContain("/reserva/");
    expect(staffBookingMessage({ shopName: "Barbearia C", when: "amanhã às 9:00", service: "Barba", link: "https://c.exemplo.test/reserva/abc" })).toContain("https://c.exemplo.test/reserva/abc");
    expect(shareBookingMessage("Barbearia C", "https://c.exemplo.test/reservar")).toContain("https://c.exemplo.test/reservar");
  });
});

describe("who may book for a customer in the panel", () => {
  it("owner: any barber; barber: only their own agenda", async () => {
    const { mayBookFor } = await import("@/features/booking/contracts");
    expect(mayBookFor({ role: "owner", userId: "o" }, "b")).toBe(true);
    expect(mayBookFor({ role: "barber", userId: "b" }, "b")).toBe(true);
    expect(mayBookFor({ role: "barber", userId: "b" }, "other")).toBe(false);
  });
});
