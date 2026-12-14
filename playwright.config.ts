import { defineConfig, devices } from "@playwright/test";

/**
 * Browser checks (accessibility with axe-core, keyboard, 360 px, PWA). They
 * reuse the HTTP e2e setup: production build, guarded test database and the
 * fictitious shops A and B, served on *.localhost (secure context for cookies).
 * Requires `npm run build` and TEST_DATABASE_URL, like `npm run test:e2e`.
 */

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
      },
    },
  ],
});
