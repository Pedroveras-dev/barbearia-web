import { sql } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";

import { login } from "@/server/auth/login";
import { resetPasswordHashGate } from "@/server/auth/password-hash";
import { getDb } from "@/server/db/client";

import { shopWithOwner, T0 } from "./auth-fixtures";

// Security review of 09/12: login needs no session and runs Argon2 (about 19 MiB each),
// even for unknown usernames. A process-wide limit bounds how many run at once.
describe("Argon2 memory guard on login (real PostgreSQL)", () => {
  afterEach(() => resetPasswordHashGate());

  it("past the limit a login answers 'busy' at once, decides nothing and creates no session", async () => {
    const a = await shopWithOwner("a");
    resetPasswordHashGate({ maxConcurrent: 1, maxQueue: 0, waitMs: 100 });

    const attempts = await Promise.all(
      ["intruso-1", "intruso-2", "intruso-3"].map((username) => login({ shopId: a.id, username, password: "senha-aleatoria-qualquer", now: T0 })),
    );
    const codes = attempts.map((result) => (result.ok ? "ok" : result.error.code)).sort();
    expect(codes).toContain("busy");
    expect(codes.filter((code) => code === "invalid_credentials").length).toBeGreaterThanOrEqual(1);
    expect(codes).not.toContain("ok");
    const sessions = await getDb().execute(sql`select count(*)::int as n from sessions where shop_id = ${a.id}`);
    expect((sessions.rows[0] as { n: number }).n).toBe(0);
  });

  it("with room again, the real owner logs in normally", async () => {
    const a = await shopWithOwner("a");
    resetPasswordHashGate({ maxConcurrent: 1, maxQueue: 0, waitMs: 100 });
    const result = await login({ shopId: a.id, username: a.owner, password: a.ownerPassword, now: T0 });
    expect(result.ok).toBe(true);
  });
});
