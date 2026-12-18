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

let visitorToken = ""; // the private link of the visitor's booking, for the tests after it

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
  // The first free time comes selected on the wheel.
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
  await expectNoAxeViolations(page);
  visitorToken = new URL(page.url()).pathname.split("/").pop() ?? "";

  // Without login, the device keeps the link: "Minhas reservas" shows it, and today's agenda (no names).
  await page.goto(shopUrl("a", "/minhas-reservas"), { waitUntil: "networkidle" });
  const mine = page.getByRole("region", { name: "Minhas reservas" });
  await expect(mine.getByText(/Corte de teste com/)).toBeVisible();
  await expect(mine.getByRole("link", { name: "Ver ou cancelar" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Próximos horários" })).toBeVisible();
  await expect(page.getByText("Cliente de Teste")).toHaveCount(0);
  await expectNoAxeViolations(page);
  await expectNoHorizontalScroll(page);

  // The home page shows the same: today's agenda and the customer's bookings.
  await page.goto(shopUrl("a", "/"), { waitUntil: "networkidle" });
  await expect(page.getByRole("region", { name: "Minhas reservas" }).getByText(/Corte de teste com/)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Próximos horários" })).toBeVisible();
  await expectNoAxeViolations(page);
});

test("POST /api/cliente: link de uma barbearia não aparece em outra", async ({ request }) => {
  expect(visitorToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
  const own = await request.post(shopUrl("a", "/api/cliente"), { data: { reservas: [visitorToken] } });
  expect(own.status()).toBe(200);
  expect(own.headers()["cache-control"]).toContain("no-store");
  const area = (await own.json()) as { mine: unknown[]; line: { rows: unknown[] } | null };
  expect(area.mine).toHaveLength(1);
  expect(JSON.stringify(area.line)).not.toContain("Cliente de Teste");
  const other = (await (await request.post(shopUrl("b", "/api/cliente"), { data: { reservas: [visitorToken] } })).json()) as { mine: unknown[]; missing: string[] };
  expect(other.mine).toHaveLength(0);
  expect(other.missing).toEqual([visitorToken]);
  expect((await request.post(shopUrl("a", "/api/cliente"), { data: { reservas: "x" } })).status()).toBe(400);
});

test("barbeiro conta um atendimento, inicia e finaliza (botões de 56 px)", async ({ page }) => {
  await signIn(page, "barbeiro", process.env.BROWSER_BARBER_A_PASSWORD);
  // The queue and today's bookings are on the panel's first screen.
  await expect(page.getByRole("heading", { level: 1, name: "Hoje" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Regras da reserva" })).toHaveCount(0);
  // The visitor's booking is on the barber's panel, today or under "Próximas reservas".
  await expect(page.getByText("Cliente de Teste").first()).toBeVisible();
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

test("cliente cancela pela lista de Minhas reservas", async ({ page }) => {
  await page.goto(shopUrl("a", `/reserva/${visitorToken}`), { waitUntil: "networkidle" }); // the device keeps the link
  await page.goto(shopUrl("a", "/minhas-reservas"), { waitUntil: "networkidle" });
  await page.getByRole("link", { name: "Ver ou cancelar" }).first().click();
  await page.waitForURL(/\/reserva\//);
  await page.getByRole("button", { name: "Cancelar reserva" }).click();
  await expect(page.getByText(/Reserva cancelada/).first()).toBeVisible();
  await page.goto(shopUrl("a", "/minhas-reservas"), { waitUntil: "networkidle" });
  await expect(page.getByRole("region", { name: "Minhas reservas" }).getByText("Cancelado", { exact: true })).toBeVisible();
});
