import { expect, test, type Page } from "@playwright/test";

import { expectNoAxeViolations, expectNoHorizontalScroll, expectTouchTargets, shopUrl } from "./a11y";

// One flow, in order: the owner turns the agenda on through the panel, a
// visitor books on the public page, the barber operates the queue.
test.describe.configure({ mode: "serial" });

async function signIn(page: Page, username: string, password: string | undefined): Promise<void> {
  if (!password) throw new Error("global setup did not provide the password");
  await page.goto(shopUrl("a", "/entrar"), { waitUntil: "networkidle" });
  await page.getByLabel("Usuário").fill(username);
  await page.getByLabel("Senha", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL(/\/painel/);
}

async function openAgenda(page: Page): Promise<void> {
  await page.goto(shopUrl("a", "/painel/agenda"), { waitUntil: "networkidle" });
  await expect(page.getByRole("heading", { level: 1, name: "Configurações" })).toBeVisible();
}

const ALL_DAYS = ["Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"];

test("dono liga a agenda pelo painel: regras, profissional, serviço e preço", async ({ page }) => {
  await signIn(page, "dono", process.env.BROWSER_OWNER_A_PASSWORD);
  await openAgenda(page);
  await expect(page.getByText("A reserva on-line está desligada")).toBeVisible();

  await page.getByRole("button", { name: "Salvar regras" }).click();
  await expect(page.getByText("Regras da reserva salvas.")).toBeVisible();

  await page.locator("summary", { hasText: "barbeiro" }).click();
  const profile = page.locator("details[open]");
  await profile.getByLabel("Nome exibido").fill("Barbeiro A");
  for (const day of ALL_DAYS) await profile.getByLabel(day, { exact: true }).fill("00:00-23:59");
  await profile.getByRole("button", { name: "Salvar profissional" }).click();
  await expect(page.getByText("Profissional salvo.")).toBeVisible();

  await page.getByLabel("Novo serviço").fill("Corte de teste");
  await page.getByRole("button", { name: "Incluir serviço" }).click();
  await expect(page.getByText("Serviço salvo.")).toBeVisible();

  await page.getByLabel("Preço (R$)").fill("35,00");
  await page.getByRole("button", { name: "Salvar preço" }).click();
  await expect(page.getByText("Preço salvo.")).toBeVisible();
  await expect(page.getByText("Barbeiro A · Corte de teste: R$ 35,00, 30 min")).toBeVisible();

  await expectNoAxeViolations(page);
  await expectNoHorizontalScroll(page);
  await expectTouchTargets(page, 44);
});

test("visitante reserva em /reservar e vê a reserva no link privado", async ({ page }) => {
  await page.goto(shopUrl("a", "/reservar"), { waitUntil: "networkidle" });
  await expect(page.getByRole("heading", { level: 1, name: "Reservar horário" })).toBeVisible();
  // No login: a short sign-up first (name and phone, kept on this device), then the booking (Jp, 17/12/2026).
  await expect(page.getByRole("heading", { name: "Primeiro, seus dados" })).toBeVisible();
  await expectNoAxeViolations(page);
  await page.getByLabel("Seu nome").fill("Cliente de Teste");
  await page.getByLabel("Telefone com DDD").fill("(85) 98888-7777");
  await page.getByRole("button", { name: "Continuar" }).click();

  await page.getByRole("link", { name: /Corte de teste/ }).click();
  await expect(page.getByRole("heading", { name: "3. Horário e seus dados" })).toBeVisible();
  // Late in the day there may be no slot left today: take the next day.
  if (await page.getByText("Não há horários livres neste dia").isVisible()) {
    await page.locator("[aria-labelledby=passo-dia] li").nth(1).getByRole("link").click();
  }
  await page.waitForLoadState("networkidle");
  // The time is a wheel: slide (or use the arrows); the first free time comes selected.
  const wheel = page.getByRole("group", { name: "Horário" });
  await expect(wheel.getByRole("radio").first()).toBeChecked();
  await expect(page.getByText(/Reservando como/)).toContainText("Cliente de Teste");
  await page.getByLabel("Observação (opcional)").fill("Corte e barba");
  await expectNoAxeViolations(page);
  await expectNoHorizontalScroll(page);
  await expectTouchTargets(page, 44);

  await page.getByRole("button", { name: "Reservar" }).click();
  await page.waitForURL(/\/reserva\/[A-Za-z0-9_-]{43}$/);
  await expect(page.getByRole("heading", { level: 1, name: "Sua reserva" })).toBeVisible();
  await expect(page.getByText("Corte de teste · R$ 35,00")).toBeVisible();
  await expect(page.getByRole("button", { name: "Cancelar reserva" })).toBeVisible();
  await expectNoAxeViolations(page);
});

test("barbeiro conta um atendimento, inicia e finaliza (botões de 56 px)", async ({ page }) => {
  await signIn(page, "barbeiro", process.env.BROWSER_BARBER_A_PASSWORD);
  // The queue and today's bookings are on the panel's first screen.
  await expect(page.getByRole("heading", { level: 1, name: "Hoje" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Regras da reserva" })).toHaveCount(0);
  await expectNoAxeViolations(page);
  await expectTouchTargets(page, 56 - 12); // inputs keep 44 px
  const small = await page.evaluate(() =>
    Array.from(document.querySelectorAll<HTMLButtonElement>("main button"))
      .filter((b) => b.getBoundingClientRect().height > 0 && b.getBoundingClientRect().height < 55.5)
      .map((b) => b.textContent?.trim()),
  );
  expect(small, "botões do painel do barbeiro menores que 56 px").toEqual([]);

  await page.getByRole("button", { name: "Contar atendimento" }).click();
  await expect(page.getByText("Atendimento contado na sua fila.")).toBeVisible();
  await expect(page.getByText("Cliente sem cadastro")).toBeVisible();
  await page.getByRole("button", { name: "Iniciar atendimento" }).first().click();
  await expect(page.getByText(/Em atendimento desde/)).toBeVisible();
  await page.getByRole("button", { name: "Finalizar corte" }).click();
  await expect(page.getByText("Corte encerrado", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(page.getByText("Corte encerrado.")).toBeVisible();
});
