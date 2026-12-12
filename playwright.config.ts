import { defineConfig, devices } from "@playwright/test";

/**
 * Browser checks (accessibility with axe-core, keyboard, 360 px, PWA). They
 * reuse the HTTP e2e setup: production build, guarded test database and the
 * fictitious shops A and B on *.barbearia.test (mapped to this machine).
 * Requires `npm run build` and TEST_DATABASE_URL, like `npm run test:e2e`.
 */
const PORT = 3199;
const ORIGINS = ["a", "b"].map((s) => `http://${s}.barbearia.test:${PORT}`).concat(`http://barbearia.test:${PORT}`);

export default defineConfig({
  testDir: "tests/browser",
  globalSetup: "./tests/browser/global-setup.ts",
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never", outputFolder: "playwright-report" }]] : "list",
  use: {
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "chromium-360",
      use: {
        ...devices["Desktop Chrome"],
        viewport: { width: 360, height: 780 },
        launchOptions: {
          args: [
            // Fictitious hosts of the tests (D-J07) resolve to the local server.
            "--host-resolver-rules=MAP *.barbearia.test localhost, MAP barbearia.test localhost",
            // The session cookie is Secure (__Host-); these test origins count as secure contexts.
            `--unsafely-treat-insecure-origin-as-secure=${ORIGINS.join(",")}`,
          ],
        },
      },
    },
  ],
});
