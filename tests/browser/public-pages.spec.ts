import { expect, test } from "@playwright/test";

import { expectNoAxeViolations, expectNoHorizontalScroll, expectTouchTargets, expectVisibleFocus, platformUrl, shopUrl } from "./a11y";

const PUBLIC_PAGES = [
  { name: "plataforma", url: platformUrl("/") },
  { name: "início A (tema escuro)", url: shopUrl("a") },
  { name: "início B (tema claro)", url: shopUrl("b") },
  { name: "vitrine A", url: shopUrl("a", "/cortes") },
  { name: "vitrine A filtrada", url: shopUrl("a", "/cortes?categoria=degrade") },
  { name: "detalhe do corte A", url: shopUrl("a", "/cortes/degrade-navalhado") },
  { name: "entrar A", url: shopUrl("a", "/entrar") },
  { name: "cliente ou barbeiro A", url: shopUrl("a", "/acesso") },
];

for (const { name, url } of PUBLIC_PAGES) {
  test(`${name}: AA (axe), 360 px sem rolagem lateral e alvos de 44 px`, async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.goto(url);
    await expect(page.locator("main")).toBeVisible();
    await expect(page.locator("h1")).toHaveCount(1);
    await expectNoAxeViolations(page);
    await expectNoHorizontalScroll(page);
    await expectTouchTargets(page, 44);
    expect(errors, "erros de JavaScript").toEqual([]);
  });
}

test("teclado: o primeiro Tab mostra foco visível", async ({ page }) => {
  // After hydration, like the other keyboard tests: a Tab pressed while React
  // takes over the page was lost now and then (seen in CI and on Windows).
  await page.goto(shopUrl("a"), { waitUntil: "networkidle" });
  await page.keyboard.press("Tab");
  await expectVisibleFocus(page);
});

test("modal de antes/depois: abre com Enter, prende o foco, fecha com Escape e devolve o foco", async ({ page }) => {
  await page.goto(shopUrl("a", "/cortes/degrade-navalhado"));
  const opener = page.getByRole("button", { name: /antes e depois/i });
  await opener.focus();
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(page.getByRole("button", { name: "Fechar" })).toBeFocused();
  await expectNoAxeViolations(page);
  // A modal <dialog> makes the page behind it inert: Tab cycles inside it and may pass
  // through the browser's own UI (then nothing of the page is focused), never the page.
  for (let i = 0; i < 6; i += 1) {
    await page.keyboard.press("Tab");
    const where = await dialog.evaluate((el) => (el.contains(document.activeElement) ? "dialog" : document.activeElement === document.body ? "browser" : "page"));
    expect(where, "foco fora do modal").not.toBe("page");
  }
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(opener).toBeFocused();
});

test("zoom de 200% (equivalente a 640 px CSS numa tela de 1280) sem rolagem lateral", async ({ page }) => {
  await page.setViewportSize({ width: 640, height: 800 });
  for (const url of [shopUrl("a"), shopUrl("a", "/cortes"), shopUrl("b", "/entrar")]) {
    await page.goto(url);
    await expectNoHorizontalScroll(page);
  }
});

test("A e B não mostram o nome uma da outra", async ({ page }) => {
  await page.goto(shopUrl("a"));
  await expect(page.getByText("Barbearia B (fictícia)")).toHaveCount(0);
  await page.goto(shopUrl("b"));
  await expect(page.getByText("Barbearia A (fictícia)")).toHaveCount(0);
});
