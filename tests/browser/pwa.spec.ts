import { expect, test } from "@playwright/test";

import { expectNoAxeViolations, shopUrl } from "./a11y";

test("cada barbearia tem o próprio app instalável (manifest, ícone e service worker)", async ({ page, request }) => {
  const a = await (await request.get(shopUrl("a", "/manifest.webmanifest"))).json();
  const b = await (await request.get(shopUrl("b", "/manifest.webmanifest"))).json();
  expect(a.name).toBe("Barbearia A (fictícia)");
  expect(b.name).toBe("Barbearia B (fictícia)");
  expect(a.theme_color).not.toBe(b.theme_color);

  const icon = await request.get(shopUrl("a", "/icone/192"));
  expect(icon.status()).toBe(200);
  expect(icon.headers()["content-type"]).toContain("image/png");
  expect((await request.get(shopUrl("a", "/icone/999"))).status()).toBe(404);

  await page.goto(shopUrl("a", "/"), { waitUntil: "networkidle" });
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("href", "/manifest.webmanifest");
  const scope = await page.evaluate(async () => (await navigator.serviceWorker.ready).scope);
  expect(scope).toBe(shopUrl("a", "/"));
});

test("página offline: acessível e sem dados da barbearia", async ({ page }) => {
  await page.goto(shopUrl("a", "/offline"));
  await expect(page.getByRole("heading", { level: 1, name: "Sem conexão" })).toBeVisible();
  await expectNoAxeViolations(page);
});
