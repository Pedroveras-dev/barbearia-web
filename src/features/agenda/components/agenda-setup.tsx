import { Notice } from "@/components/ui/notice";
import { TextField } from "@/components/ui/text-field";

import { addDaysOffAction, removeDaysOffAction, saveBarberAction, saveOfferAction, saveServiceAction, saveSettingsAction } from "../actions";
import type { OwnerSetup } from "../server/panel";
import { SelectField, SetupForm } from "./setup-form";

const DAYS = [
  ["mon", "seg", "Segunda"],
  ["tue", "ter", "Terça"],
  ["wed", "qua", "Quarta"],
  ["thu", "qui", "Quinta"],
  ["fri", "sex", "Sexta"],
  ["sat", "sab", "Sábado"],
  ["sun", "dom", "Domingo"],
] as const;
const YES_NO = [
  { value: "sim", label: "Sim" },
  { value: "nao", label: "Não" },
];
const hoursText = (list: readonly (readonly [string, string])[] | undefined) => (list ?? []).map(([a, b]) => `${a}-${b}`).join(", ");

/** Owner only: agenda rules, team hours, services, prices and days off. */
export function AgendaSetup({ setup, today }: { setup: OwnerSetup; today: string }) {
  const s = setup.settings;
  const profiles = setup.staff.filter((m) => m.profile);
  const barberOptions = profiles.map((m) => ({ value: m.userId, label: m.profile!.displayName }));
  const serviceOptions = setup.services.filter((x) => x.active).map((x) => ({ value: x.id, label: x.name }));

  return (
    <div className="flex flex-col gap-12">
      <section aria-labelledby="regras" className="flex flex-col gap-4">
        <h2 id="regras" className="text-title font-semibold">
          Regras da reserva
        </h2>
        {!s ? <Notice>A reserva on-line está desligada. Salve as regras abaixo para ligá-la.</Notice> : null}
        <SetupForm action={saveSettingsAction} submit="Salvar regras">
          <TextField label="Antecedência mínima (minutos)" name="antecedencia" type="number" inputMode="numeric" min={60} defaultValue={s?.minLeadMinutes ?? 60} hint="Pelo menos 60 minutos." />
          <TextField label="Intervalo entre horários (minutos)" name="intervalo" type="number" inputMode="numeric" defaultValue={s?.slotStepMinutes ?? 15} />
          <TextField label="Até quantos dias à frente" name="horizonte" type="number" inputMode="numeric" defaultValue={s?.horizonDays ?? 30} />
          <TextField label="Reservas ativas por telefone" name="limite" type="number" inputMode="numeric" defaultValue={s?.maxActivePerPhone ?? 2} />
          <TextField label="Sinal por Pix (% de 20 a 30; vazio = sem sinal)" name="sinal" type="number" inputMode="numeric" min={20} max={30} defaultValue={s?.depositPercent ?? ""} hint="O sinal só é cobrado com a conta do Mercado Pago conectada." />
        </SetupForm>
      </section>

      <section aria-labelledby="equipe" className="flex flex-col gap-6">
        <h2 id="equipe" className="text-title font-semibold">
          Profissionais e horários
        </h2>
        <p className="max-w-prose text-muted">Horários no formato 09:00-12:00, 13:00-18:00. Dia vazio = não atende.</p>
        {setup.staff.map((m) => (
          <details key={m.userId} className="rounded-ui border border-muted p-4">
            <summary className="flex min-h-11 cursor-pointer items-center font-semibold">
              {m.profile?.displayName ?? m.username} {m.profile ? (m.profile.bookable ? "· recebe reservas" : "· sem reservas") : "· sem perfil na agenda"}
            </summary>
            <div className="pt-4">
              <SetupForm action={saveBarberAction} submit="Salvar profissional">
                <input type="hidden" name="usuario" value={m.userId} />
                <TextField label="Nome exibido" name="nome" defaultValue={m.profile?.displayName ?? m.username} required maxLength={60} />
                <SelectField label="Recebe reservas on-line?" name="reservavel" options={YES_NO} defaultValue={m.profile?.bookable === false ? "nao" : "sim"} />
                <TextField label="Ordem na lista" name="posicao" type="number" inputMode="numeric" defaultValue={m.profile?.position ?? 0} />
                {DAYS.map(([key, field, label]) => (
                  <TextField key={key} label={label} name={`horas_${field}`} defaultValue={hoursText(m.profile?.hours[key])} placeholder="09:00-18:00" />
                ))}
              </SetupForm>
            </div>
          </details>
        ))}
      </section>

      <section aria-labelledby="servicos" className="flex flex-col gap-6">
        <h2 id="servicos" className="text-title font-semibold">
          Serviços
        </h2>
        {setup.services.map((service) => (
          <details key={service.id} className="rounded-ui border border-muted p-4">
            <summary className="flex min-h-11 cursor-pointer items-center font-semibold">
              {service.name}
              {service.active ? "" : " (inativo)"}
            </summary>
            <div className="pt-4">
              <SetupForm action={saveServiceAction} submit="Salvar serviço">
                <input type="hidden" name="id" value={service.id} />
                <TextField label="Nome" name="nome" defaultValue={service.name} required maxLength={80} />
                <TextField label="Margem depois do atendimento (minutos)" name="margem" type="number" inputMode="numeric" defaultValue={service.bufferMinutes} />
                <TextField label="Ordem" name="posicao" type="number" inputMode="numeric" defaultValue={service.position} />
                <SelectField label="Ativo?" name="ativo" options={YES_NO} defaultValue={service.active ? "sim" : "nao"} />
              </SetupForm>
            </div>
          </details>
        ))}
        <SetupForm action={saveServiceAction} submit="Incluir serviço" variant="secondary">
          <TextField label="Novo serviço" name="nome" required maxLength={80} />
          <TextField label="Margem depois do atendimento (minutos)" name="margem" type="number" inputMode="numeric" defaultValue={0} />
        </SetupForm>
      </section>

      <section aria-labelledby="precos" className="flex flex-col gap-4">
        <h2 id="precos" className="text-title font-semibold">
          Preço e duração por profissional
        </h2>
        {setup.offers.length > 0 ? (
          <ul className="flex flex-col gap-1">
            {setup.offers.map((o) => (
              <li key={`${o.barberId}-${o.serviceId}`}>
                {barberOptions.find((b) => b.value === o.barberId)?.label ?? "—"} · {setup.services.find((x) => x.id === o.serviceId)?.name ?? "—"}: {o.price}, {o.durationMinutes} min
                {o.active ? "" : " (inativo)"}
              </li>
            ))}
          </ul>
        ) : null}
        {barberOptions.length === 0 || serviceOptions.length === 0 ? (
          <Notice>Cadastre pelo menos um profissional e um serviço para definir preços.</Notice>
        ) : (
          <SetupForm action={saveOfferAction} submit="Salvar preço">
            <SelectField label="Profissional" name="barbeiro" options={barberOptions} />
            <SelectField label="Serviço" name="servico" options={serviceOptions} />
            <TextField label="Preço (R$)" name="preco" inputMode="decimal" placeholder="35,00" required />
            <TextField label="Duração (minutos)" name="duracao" type="number" inputMode="numeric" defaultValue={30} required />
            <SelectField label="Oferecer?" name="ativo" options={YES_NO} />
          </SetupForm>
        )}
      </section>

      <section aria-labelledby="folgas" className="flex flex-col gap-4">
        <h2 id="folgas" className="text-title font-semibold">
          Folgas
        </h2>
        {setup.timeOff.length === 0 ? <p className="text-muted">Nenhuma folga marcada.</p> : null}
        <ul className="flex flex-col gap-3">
          {setup.timeOff.map((t) => (
            <li key={t.id} className="flex flex-col gap-2 rounded-ui border border-muted p-4">
              <span>
                {t.barber}: {t.from === t.to ? t.from : `${t.from} a ${t.to}`}
              </span>
              <SetupForm action={removeDaysOffAction} submit="Remover folga" variant="secondary">
                <input type="hidden" name="id" value={t.id} />
              </SetupForm>
            </li>
          ))}
        </ul>
        {barberOptions.length > 0 ? (
          <SetupForm action={addDaysOffAction} submit="Marcar folga">
            <SelectField label="Profissional" name="barbeiro" options={barberOptions} />
            <TextField label="De" name="de" type="date" min={today} required />
            <TextField label="Até (vazio = só um dia)" name="ate" type="date" min={today} />
          </SetupForm>
        ) : null}
      </section>
    </div>
  );
}
