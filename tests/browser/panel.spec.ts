import { expect, test, type Page } from "@playwright/test";

import { expectNoAxeViolations, expectNoHorizontalScroll, expectTouchTargets, shopUrl } from "./a11y";

async function signIn(page: Page, username: string, password: string | undefined): Promise<void> {
  if (!password) throw new Error("global setup did not provide the password");
  // Wait for hydration: typing into a server-rendered form before it would be lost.
  await page.goto(shopUrl("a", "/entrar"), { waitUntil: "networkidle" });
  await page.getByLabel("Usuário").fill(username);
  await page.getByLabel("Senha", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL(/\/painel/);
}

test("painel do dono: AA (axe), 360 px e alvos de 44 px", async ({ page }) => {
  await signIn(page, "dono", process.env.BROWSER_OWNER_A_PASSWORD);
  await expect(page.getByRole("heading", { level: 1, name: "Painel" })).toBeVisible();
  await expectNoAxeViolations(page);
  await expectNoHorizontalScroll(page);
  await expectTouchTargets(page, 44);
});

test("painel do barbeiro: AA (axe) e ações da fila com 56 px", async ({ page }) => {
  await signIn(page, "barbeiro", process.env.BROWSER_BARBER_A_PASSWORD);
  await expectNoAxeViolations(page);
  const small = await page.evaluate(() =>
    Array.from(document.querySelectorAll<HTMLButtonElement>("main section button"))
      .filter((b) => b.getBoundingClientRect().height > 0 && b.getBoundingClientRect().height < 55.5)
      .map((b) => b.textContent?.trim()),
  );
  expect(small, "botões do painel do barbeiro menores que 56 px").toEqual([]);
});

test("entrar só com teclado", async ({ page }) => {
  const password = process.env.BROWSER_OWNER_A_PASSWORD ?? "";
  await page.goto(shopUrl("a", "/entrar"), { waitUntil: "networkidle" });
  await page.getByLabel("Usuário").focus();
  await page.keyboard.type("dono");
  await page.keyboard.press("Tab");
  await page.keyboard.type(password);
  await page.keyboard.press("Enter");
  await page.waitForURL(/\/painel/);
  await expect(page.getByRole("heading", { level: 1, name: "Painel" })).toBeVisible();
});
