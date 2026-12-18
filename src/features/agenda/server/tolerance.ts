import "server-only";

import type { AuthSession } from "@/server/auth/types";
import { tenantDb } from "@/server/db/tenant";

/** The signed-in person's own tolerance, in minutes (5 by default). */
export function loadMyTolerance(session: AuthSession): Promise<number> {
  return tenantDb(session.shopId).agenda.toleranceOf(session.userId);
}

/** Minutes offered on the wheel: every minute up to 15, then every 5 up to 60. */
export const TOLERANCE_CHOICES = [...Array.from({ length: 16 }, (_, i) => i), 20, 25, 30, 35, 40, 45, 50, 55, 60];
