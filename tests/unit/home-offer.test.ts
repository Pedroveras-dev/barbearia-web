import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const { priceRows, shortDuration, wallPrice } = await import("@/features/booking/server/home-offer");

describe("price table (Figma C1 'Tabela de preços')", () => {
  it("writes prices and durations as on the wall", () => {
    expect(wallPrice(4000)).toBe("40");
    expect(wallPrice(4250)).toBe("42,50");
    expect(shortDuration(40)).toBe("40 min");
    expect(shortDuration(70)).toBe("1h10");
    expect(shortDuration(60)).toBe("1h");
  });
  it("one row per service: lowest price; 'a partir de' when prices differ, otherwise who does it", () => {
    const svc = (serviceId: string, name: string, priceCents: number, durationMinutes: number) => ({ serviceId, name, priceCents, durationMinutes, bufferMinutes: 0 });
    const rows = priceRows({
      config: {} as never,
      deposit: null,
      serviceOrder: ["d", "s", "b", "p"],
      offers: [
        { barberId: "r", barberName: "Rafael", services: [svc("d", "Corte degradê", 4500, 40), svc("p", "Pezinho e sobrancelha", 1500, 15), svc("b", "Barba completa", 3000, 30)] },
        { barberId: "b", barberName: "Bruno", services: [svc("d", "Corte degradê", 4000, 40), svc("p", "Pezinho e sobrancelha", 1500, 15), svc("s", "Corte social", 3500, 30)] },
      ],
    });
    expect(rows.map((r) => [r.name, r.price, r.detail])).toEqual([
      ["Corte degradê", "40", "40 min · a partir de"],
      ["Corte social", "35", "30 min · Bruno"],
      ["Barba completa", "30", "30 min · Rafael"],
      ["Pezinho e sobrancelha", "15", "15 min · Rafael ou Bruno"],
    ]);
    expect(rows[0]?.href).toBe("/reservar?servico=d");
  });
});
