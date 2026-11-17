/** Role matrix confirmed by Jp on 17/11/2026 (DECISOES.md §3). Visitors have no session. */
export const ROLES = ["owner", "barber"] as const;
export type Role = (typeof ROLES)[number];

export const CAPABILITIES = [
  "shop.read_private",
  "shop.manage_public",
  "catalog.manage",
  "queue.operate",
  "staff.manage",
  "staff.revoke_sessions",
] as const;
export type Capability = (typeof CAPABILITIES)[number];

const MATRIX: Record<Role, ReadonlySet<Capability>> = {
  owner: new Set(CAPABILITIES),
  barber: new Set<Capability>(["shop.read_private", "queue.operate"]),
};

export function isRole(value: unknown): value is Role {
  return typeof value === "string" && (ROLES as readonly string[]).includes(value);
}

export function can(role: Role, capability: Capability): boolean {
  return isRole(role) && MATRIX[role].has(capability);
}
