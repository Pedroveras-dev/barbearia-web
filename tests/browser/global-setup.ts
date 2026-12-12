import type { TestProject } from "vitest/node";

import startHttpE2e from "../e2e/global-setup";

/**
 * Same server and data as the HTTP e2e tests. The random passwords of this run
 * reach the browser tests through the environment (never committed).
 */
export default async function globalSetup(): Promise<() => Promise<void>> {
  const provided = new Map<string, unknown>();
  const project = { provide: (key: string, value: unknown) => provided.set(key, value) } as unknown as TestProject;
  const teardown = await startHttpE2e(project);
  const passwords = provided.get("passwords") as { ownerA: string; barberA: string };
  process.env.BROWSER_OWNER_A_PASSWORD = passwords.ownerA;
  process.env.BROWSER_BARBER_A_PASSWORD = passwords.barberA;
  return teardown;
}
