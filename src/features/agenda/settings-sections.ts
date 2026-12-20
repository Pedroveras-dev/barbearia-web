import type { OwnerSetup } from "./server/panel";

/**
 * "Ajustes" is a short index; each item opens alone (/painel/agenda?secao=…),
 * so the owner sees one subject at a time. The same address comes back after
 * saving, and the browser's Back returns to the index.
 */
export const SETTINGS_SECTIONS = {
  regras: "Regras da reserva",
  profissionais: "Profissionais e horários",
  servicos: "Serviços",
  precos: "Preço e duração",
  folgas: "Folgas",
  equipe: "Acessos da equipe",
} as const;

export type SettingsSection = keyof typeof SETTINGS_SECTIONS;

export const isSettingsSection = (value: unknown): value is SettingsSection => typeof value === "string" && Object.hasOwn(SETTINGS_SECTIONS, value);
export const settingsHref = (section: SettingsSection) => `/painel/agenda?secao=${section}`;

const count = (n: number, one: string, many: string) => (n === 1 ? `1 ${one}` : `${n} ${many}`);

export type SettingsItem = { section: SettingsSection; title: string; summary: string; missing: boolean };

/** The index: what is configured today, and what still keeps on-line booking off. */
export function describeSettings(setup: OwnerSetup): SettingsItem[] {
  const s = setup.settings;
  const bookable = setup.staff.filter((m) => m.profile?.bookable).length;
  const services = setup.services.filter((x) => x.active).length;
  const offers = setup.offers.filter((x) => x.active).length;
  const item = (section: SettingsSection, summary: string, missing = false): SettingsItem => ({ section, title: SETTINGS_SECTIONS[section], summary, missing });
  return [
    item(
      "regras",
      s ? `De ${s.minLeadMinutes} min a ${count(s.horizonDays, "dia", "dias")} antes, ${s.depositPercent === null ? "sem sinal por Pix" : `sinal de ${s.depositPercent}% por Pix`}` : "Falta salvar: a reserva on-line está desligada",
      !s,
    ),
    item("profissionais", bookable > 0 ? count(bookable, "recebe reservas", "recebem reservas") : "Falta cadastrar quem recebe reservas", bookable === 0),
    item("servicos", services > 0 ? count(services, "serviço ativo", "serviços ativos") : "Falta incluir o primeiro serviço", services === 0),
    item("precos", offers > 0 ? count(offers, "preço definido", "preços definidos") : "Falta definir os preços", offers === 0),
    item("folgas", setup.timeOff.length > 0 ? count(setup.timeOff.length, "folga marcada", "folgas marcadas") : "Nenhuma marcada"),
    item("equipe", count(setup.staff.length, "pessoa com acesso ao painel", "pessoas com acesso ao painel")),
  ];
}
