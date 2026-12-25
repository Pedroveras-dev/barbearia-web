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

/** The settings index (Ajustes), always reached by a person's path: the tab bar. */
async function openSettings(page: Page): Promise<void> {
  await page.getByRole("navigation", { name: "Navegação do painel" }).getByRole("link", { name: "Ajustes" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Ajustes" })).toBeVisible();
}

/** Opens one section from the index; each section has its own title. */
async function openSection(page: Page, name: string): Promise<void> {
  await page.getByRole("link", { name: new RegExp(`^${name}`) }).click();
  await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
}

let bookingUrl = "";

const ALL_DAYS = ["Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"];

test("dono liga a agenda pelo painel: regras, profissional, serviço e preço", async ({ page }) => {
  await signIn(page, "dono", process.env.BROWSER_OWNER_A_PASSWORD);
  await openSettings(page);
  // The index says what is missing for customers to book, and is itself accessible.
  await expect(page.getByText("Para receber reservas pelo site, falta completar")).toBeVisible();
  await expectNoAxeViolations(page);
  await expectNoHorizontalScroll(page);
  await expectTouchTargets(page, 44);

  await openSection(page, "Regras da reserva");
  await expect(page.getByText("A reserva on-line está desligada")).toBeVisible();

  await page.getByRole("button", { name: "Salvar regras" }).click();
  await expect(page.getByText("Regras da reserva salvas.")).toBeVisible();
  await expect(page).toHaveURL(/secao=regras/); // saving keeps the person in the same section

  await openSettings(page);
  await openSection(page, "Profissionais e horários");

  await page.locator("summary", { hasText: "barbeiro" }).click();
  const profile = page.locator("details[open]");
  await profile.getByLabel("Nome exibido").fill("Barbeiro A");
  for (const day of ALL_DAYS) await profile.getByLabel(day, { exact: true }).fill("00:00-23:59");
  await profile.getByRole("button", { name: "Salvar profissional" }).click();
  await expect(page.getByText("Profissional salvo.")).toBeVisible();

  await openSettings(page);
  await openSection(page, "Serviços");
  await page.getByLabel("Novo serviço").fill("Corte de teste");
  await page.getByRole("button", { name: "Incluir serviço" }).click();
  await expect(page.getByText("Serviço salvo.")).toBeVisible();

  await openSettings(page);
  await openSection(page, "Preço e duração");
  await page.getByLabel("Preço (R$)").fill("30,00");
  await page.getByRole("button", { name: "Salvar preço" }).click();
  await expect(page.getByText("Preço salvo.")).toBeVisible();
  // An existing price is edited in place, already filled in.
  await page.locator("summary", { hasText: "Barbeiro A · Corte de teste: R$ 30,00, 30 min" }).click();
  const offer = page.locator("details[open]");
  await expect(offer.getByLabel("Preço (R$)")).toHaveValue("30,00");
  await expect(offer.getByLabel("Duração (minutos)")).toHaveValue("30");
  await offer.getByLabel("Preço (R$)").fill("35,00");
  await offer.getByRole("button", { name: "Salvar alteração" }).click();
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

  // Steps on one screen (Jp, 17/12/2026, after Navalha & Co.): only one barber, so "Profissional" is skipped.
  await expect(page.getByText("Etapa 1 de 3")).toBeVisible();
  const apiCalls: string[] = [];
  page.on("request", (r) => r.url().includes("/api/horarios") && apiCalls.push(r.url()));
  const before = page.url();
  await page.getByRole("button", { name: /Corte de teste/ }).click();
  await expect(page.getByRole("heading", { name: "Data e hora" })).toBeFocused();
  await expect(page.getByText("Etapa 2 de 3")).toBeVisible();
  // Late in the day there may be no slot left today: take the next day.
  const wheel = page.getByRole("group", { name: "Horário" });
  await expect(wheel.or(page.getByText("Não há horários livres neste dia"))).toBeVisible();
  if (await page.getByText("Não há horários livres neste dia").isVisible()) {
    await page.getByRole("list", { name: "Dia" }).getByRole("button").nth(1).click();
  }
  // Figma C7: the day's times as a grid; nothing is chosen until the customer taps one.
  await expect(wheel.getByRole("radio").first()).not.toBeChecked();
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(page.getByText("Escolha um horário livre para continuar.")).toBeVisible();
  await wheel.locator("label").first().click();
  await expect(wheel.getByRole("radio").first()).toBeChecked();
  expect(apiCalls.length, "horários buscados pela rota leve").toBeGreaterThan(0);
  expect(new URL(page.url()).pathname).toBe(new URL(before).pathname); // no page change, only the URL query
  await expectNoAxeViolations(page);
  await expectNoHorizontalScroll(page);
  await expectTouchTargets(page, 44);
  await page.getByRole("button", { name: "Continuar" }).click();

  await expect(page.getByRole("heading", { name: "Confirmação" })).toBeFocused();
  await expect(page.getByText("Etapa 3 de 3")).toBeVisible();
  await expect(page.getByRole("definition").filter({ hasText: "Corte de teste" })).toBeVisible();
  await expect(page.getByRole("definition").filter({ hasText: "Cliente de Teste" })).toBeVisible();
  await expect(page.getByRole("definition").filter({ hasText: "R$ 35,00" })).toBeVisible();
  await page.getByLabel("Observação (opcional)").fill("Corte e barba");
  await expectNoAxeViolations(page);
  await expectNoHorizontalScroll(page);

  await page.getByRole("button", { name: "Confirmar reserva" }).click();
  await page.waitForURL(/\/reserva\/[A-Za-z0-9_-]{43}$/);
  await expect(page.getByRole("heading", { level: 1, name: "Sua reserva" })).toBeVisible();
  await expect(page.getByText("Corte de teste · R$ 35,00")).toBeVisible();
  await expect(page.getByRole("button", { name: "Cancelar reserva" })).toBeVisible();
  await expect(page.getByLabel("Link desta reserva")).toHaveValue(page.url());
  await expectNoAxeViolations(page);
  bookingUrl = page.url();
});

test("cliente só cancela depois de confirmar (pelo teclado)", async ({ page }) => {
  await page.goto(bookingUrl, { waitUntil: "networkidle" });
  const cancel = page.getByRole("button", { name: "Cancelar reserva" });
  await cancel.focus();
  await page.keyboard.press("Enter");
  // One tap only asks; the safe answer has the focus.
  const keep = page.getByRole("button", { name: "Manter reserva" });
  await expect(keep).toBeFocused();
  await expectNoAxeViolations(page);
  await expectNoHorizontalScroll(page);
  await page.keyboard.press("Enter");
  await expect(cancel).toBeFocused();
  await page.reload({ waitUntil: "networkidle" });
  await expect(cancel).toBeVisible(); // nothing was cancelled

  await cancel.click();
  await page.getByRole("button", { name: "Sim, cancelar" }).click();
  await page.waitForURL(/cancelada=1/);
  await expect(cancel).toHaveCount(0);
});

test("barbeiro conta um atendimento, inicia e finaliza (botões de 56 px)", async ({ page }) => {
  await signIn(page, "barbeiro", process.env.BROWSER_BARBER_A_PASSWORD);
  // The queue and today's bookings are on the panel's first screen.
  await expect(page.getByRole("heading", { level: 1, name: "Hoje" })).toBeVisible();
  // The barber's settings: own tolerance and the links to share, none of the owner's sections.
  await openSettings(page);
  await expect(page.getByRole("link", { name: /^Tolerância de atraso/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Links para divulgar/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /^Regras da reserva/ })).toHaveCount(0);
  await page.goto(shopUrl("a", "/painel/agenda?secao=regras"), { waitUntil: "networkidle" });
  await expect(page.getByRole("button", { name: "Salvar regras" })).toHaveCount(0);
  await page.goto(shopUrl("a", "/painel"), { waitUntil: "networkidle" });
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
  await expect(page.getByText("Cliente sem cadastro", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Iniciar atendimento" }).first().click();
  await expect(page.getByText(/Em atendimento desde/)).toBeVisible();
  await page.getByRole("button", { name: "Finalizar corte" }).click();
  await expect(page.getByText("Corte encerrado", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Continuar" }).click();
  await expect(page.getByText("Corte encerrado.")).toBeVisible();
});

test("GET /api/horarios: horários do host; parâmetros inválidos e barbeiro de outra barbearia recusados", async ({ page, request }) => {
  // The customer saved name and phone in the previous test only in that page's storage: sign up again.
  await page.goto(shopUrl("a", "/reservar"), { waitUntil: "networkidle" });
  await page.getByLabel("Seu nome").fill("Cliente de Teste");
  await page.getByLabel("Telefone com DDD").fill("(85) 98888-7777");
  await page.getByRole("button", { name: "Continuar" }).click();
  await page.getByRole("button", { name: /Corte de teste/ }).click();
  await expect(page).toHaveURL(/servico=/); // the steps keep the selection in the URL
  const barber = /barbeiro=([0-9a-f-]{36})/.exec(page.url())?.[1];
  const service = /servico=([0-9a-f-]{36})/.exec(page.url())?.[1];
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Fortaleza" }).format(new Date());
  expect(barber && service).toBeTruthy();
  const query = `barbeiro=${barber}&servico=${service}&data=${day}`;
  const ok = await request.get(shopUrl("a", `/api/horarios?${query}`));
  expect(ok.status()).toBe(200);
  expect(ok.headers()["cache-control"]).toContain("no-store");
  expect(Array.isArray((await ok.json()).slots)).toBe(true);
  expect((await request.get(shopUrl("a", "/api/horarios?barbeiro=x&servico=y&data=hoje"))).status()).toBe(400);
  // Shop B never answers with A's barber, whatever the query says.
  const other = await request.get(shopUrl("b", `/api/horarios?${query}`));
  expect(other.status()).toBe(404);
  expect(await other.text()).not.toContain("slots");
});
