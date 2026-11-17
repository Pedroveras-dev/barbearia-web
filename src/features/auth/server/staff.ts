import "server-only";

import { listStaff } from "@/server/auth/staff";
import type { AuthSession } from "@/server/auth/types";

/** Staff list for the panel, or null when the role cannot manage staff. */
export async function loadStaff(session: AuthSession) {
  const result = await listStaff(session);
  return result.ok ? result.data : null;
}
