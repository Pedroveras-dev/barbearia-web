import { describe, expect, it } from "vitest";

import { formatBrl, parseBrlInput, percentCeil, percentFloor } from "@/lib/money";

describe("money in cents", () => {
  it("rounds the deposit up to the next cent", () => {
    expect(percentCeil(3500, 20)).toBe(700);
    expect(percentCeil(3333, 20)).toBe(667); // 666,6 → 667
    expect(percentCeil(1, 20)).toBe(1);
    expect(percentCeil(0, 30)).toBe(0);
  });

  it("rounds kept amounts down (favoring the customer)", () => {
    expect(percentFloor(667, 50)).toBe(333);
    expect(percentFloor(667, 100)).toBe(667);
    expect(percentFloor(667, 0)).toBe(0);
  });

  it("refuses fractional cents and percentages out of range", () => {
    expect(() => percentCeil(10.5, 20)).toThrow(RangeError);
    expect(() => percentCeil(-1, 20)).toThrow(RangeError);
    expect(() => percentCeil(100, 20.5)).toThrow(RangeError);
    expect(() => percentFloor(100, 101)).toThrow(RangeError);
  });

  it("formats and parses reais", () => {
    expect(formatBrl(3550).replace(/\s/g, " ")).toBe("R$ 35,50");
    expect(parseBrlInput("35")).toBe(3500);
    expect(parseBrlInput("35,5")).toBe(3550);
    expect(parseBrlInput("R$ 1.234,56")).toBe(123456);
    for (const bad of ["", "35.5", "-1", "1,234", "abc", "35,555", "1.23,00"]) expect(parseBrlInput(bad)).toBeNull();
    expect(parseBrlInput("100001", 10_000_000)).toBeNull();
  });
});
