import { describe, expect, it } from "vitest";

import { CAPABILITIES, can, type Capability } from "@/server/auth/permissions";

// Matrix confirmed by Jp on 17/11/2026 (DECISOES.md §3). Visitors have no session, so no capability.
const expected: Record<Capability, { owner: boolean; barber: boolean }> = {
  "shop.read_private": { owner: true, barber: true },
  "shop.manage_public": { owner: true, barber: false },
  "catalog.manage": { owner: true, barber: false },
  "queue.operate": { owner: true, barber: true },
  "staff.manage": { owner: true, barber: false },
  "staff.revoke_sessions": { owner: true, barber: false },
};

describe("role → capability matrix", () => {
  it("lists exactly the expected capabilities", () => {
    expect([...CAPABILITIES].sort()).toEqual(Object.keys(expected).sort());
  });

  it.each(Object.entries(expected))("%s", (capability, roles) => {
    expect(can("owner", capability as Capability)).toBe(roles.owner);
    expect(can("barber", capability as Capability)).toBe(roles.barber);
  });

  it("denies unknown roles (e.g. a tampered value)", () => {
    expect(can("admin" as never, "staff.manage")).toBe(false);
  });
});
