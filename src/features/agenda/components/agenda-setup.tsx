import type { ReactNode } from "react";

import { Notice } from "@/components/ui/notice";
import { TextField } from "@/components/ui/text-field";

import { addDaysOffAction, removeDaysOffAction, saveBarberAction, saveOfferAction, saveServiceAction, saveSettingsAction } from "../actions";
import type { OwnerSetup } from "../server/panel";
import type { SettingsSection } from "../settings-sections";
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

const profilesOf = (setup: OwnerSetup) => setup.staff.filter((m) => m.profile).map((m) => ({ value: m.userId, label: m.profile!.displayName }));

/** Owner only: one subject of the agenda at a time; the page gives the title. */
export function AgendaSection({ section, setup, today }: { section: Exclude<SettingsSection, "equipe">; setup: OwnerSetup; today: string }) {
  switch (section) {
    case "regras":
      return <Rules settings={setup.settings} />;
    case "profissionais":
      return <Barbers setup={setup} />;
    case "servicos":
      return <Services setup={setup} />;
    case "precos":
      return <Offers setup={setup} />;
    case "folgas":
      return <DaysOff setup={setup} today={today} />;
  }
}

/** An existing item: says what it is, and opens the filled-in form to change it. */
function EditRow({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="rounded-ui border border-muted px-4 py-2">
      <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-3 font-semibold">
        <span>{title}</span>
        <span className="text-sm font-normal underline underline-offset-4">Editar</span>
      </summary>
      <div className="py-3">{children}</div>
    </details>
  );
}

function Rules({ settings: s }: { settings: OwnerSetup["settings"] }) {
  return (
    <div className="flex flex-col gap-6">
      {!s ? <Notice>A reserva on-line está desligada. Salve as regras abaixo para ligá-la.</Notice> : null}
      <SetupForm action={saveSettingsAction} submit="Salvar regras">
        <TextField label="Antecedência mínima (minutos)" name="antecedencia" type="number" inputMode="numeric" min={60} defaultValue={s?.minLeadMinutes ?? 60} hint="Pelo menos 60 minutos." />
        <TextField label="Intervalo entre horários (minutos)" name="intervalo" type="number" inputMode="numeric" defaultValue={s?.slotStepMinutes ?? 15} />
        <TextField label="Até quantos dias à frente" name="horizonte" type="number" inputMode="numeric" defaultValue={s?.horizonDays ?? 30} />
        <TextField label="Reservas ativas por telefone" name="limite" type="number" inputMode="numeric" defaultValue={s?.maxActivePerPhone ?? 2} />
        <TextField label="Sinal por Pix (% de 20 a 30; vazio = sem sinal)" name="sinal" type="number" inputMode="numeric" min={20} max={30} defaultValue={s?.depositPercent ?? ""} hint="O sinal só é cobrado com a conta do Mercado Pago conectada." />
      </SetupForm>
    </div>
  );
}

function Barbers({ setup }: { setup: OwnerSetup }) {
  return (
    <div className="flex flex-col gap-6">
      <p className="max-w-prose text-muted">Horários no formato 09:00-12:00, 13:00-18:00. Dia vazio = não atende.</p>
      {setup.staff.map((m) => (
        <EditRow key={m.userId} title={`${m.profile?.displayName ?? m.username} ${m.profile ? (m.profile.bookable ? "· recebe reservas" : "· sem reservas") : "· sem perfil na agenda"}`}>
          <SetupForm action={saveBarberAction} submit="Salvar profissional">
            <input type="hidden" name="usuario" value={m.userId} />
            <TextField label="Nome exibido" name="nome" defaultValue={m.profile?.displayName ?? m.username} required maxLength={60} />
            <SelectField label="Recebe reservas on-line?" name="reservavel" options={YES_NO} defaultValue={m.profile?.bookable === false ? "nao" : "sim"} />
            <TextField label="Ordem na lista" name="posicao" type="number" inputMode="numeric" defaultValue={m.profile?.position ?? 0} />
            {DAYS.map(([key, field, label]) => (
              <TextField key={key} label={label} name={`horas_${field}`} defaultValue={hoursText(m.profile?.hours[key])} placeholder="09:00-18:00" />
            ))}
          </SetupForm>
        </EditRow>
      ))}
    </div>
  );
}

function Services({ setup }: { setup: OwnerSetup }) {
  return (
    <div className="flex flex-col gap-6">
      {setup.services.map((service) => (
        <EditRow key={service.id} title={`${service.name}${service.active ? "" : " (inativo)"}`}>
          <SetupForm action={saveServiceAction} submit="Salvar serviço">
            <input type="hidden" name="id" value={service.id} />
            <TextField label="Nome" name="nome" defaultValue={service.name} required maxLength={80} />
            <TextField label="Margem depois do atendimento (minutos)" name="margem" type="number" inputMode="numeric" defaultValue={service.bufferMinutes} />
            <TextField label="Ordem" name="posicao" type="number" inputMode="numeric" defaultValue={service.position} />
            <SelectField label="Ativo?" name="ativo" options={YES_NO} defaultValue={service.active ? "sim" : "nao"} />
          </SetupForm>
        </EditRow>
      ))}
      <SetupForm action={saveServiceAction} submit="Incluir serviço" variant="secondary">
        <TextField label="Novo serviço" name="nome" required maxLength={80} />
        <TextField label="Margem depois do atendimento (minutos)" name="margem" type="number" inputMode="numeric" defaultValue={0} />
      </SetupForm>
    </div>
  );
}

function Offers({ setup }: { setup: OwnerSetup }) {
  const barberOptions = profilesOf(setup);
  const serviceOptions = setup.services.filter((x) => x.active).map((x) => ({ value: x.id, label: x.name }));
  return (
    <div className="flex flex-col gap-6">
      {setup.offers.map((o) => {
        const title = `${barberOptions.find((b) => b.value === o.barberId)?.label ?? "—"} · ${setup.services.find((x) => x.id === o.serviceId)?.name ?? "—"}: ${o.price}, ${o.durationMinutes} min${o.active ? "" : " (inativo)"}`;
        return (
          <EditRow key={`${o.barberId}-${o.serviceId}`} title={title}>
            <SetupForm action={saveOfferAction} submit="Salvar alteração">
              <input type="hidden" name="barbeiro" value={o.barberId} />
              <input type="hidden" name="servico" value={o.serviceId} />
              <TextField label="Preço (R$)" name="preco" inputMode="decimal" defaultValue={(o.priceCents / 100).toFixed(2).replace(".", ",")} required />
              <TextField label="Duração (minutos)" name="duracao" type="number" inputMode="numeric" defaultValue={o.durationMinutes} required />
              <SelectField label="Oferecer?" name="ativo" options={YES_NO} defaultValue={o.active ? "sim" : "nao"} />
            </SetupForm>
          </EditRow>
        );
      })}
      {barberOptions.length === 0 || serviceOptions.length === 0 ? (
        <Notice>Cadastre pelo menos um profissional e um serviço para definir preços.</Notice>
      ) : (
        <>
          <h2 className="text-lead font-semibold">Definir um preço</h2>
          <SetupForm action={saveOfferAction} submit="Salvar preço">
            <SelectField label="Profissional" name="barbeiro" options={barberOptions} />
            <SelectField label="Serviço" name="servico" options={serviceOptions} />
            <TextField label="Preço (R$)" name="preco" inputMode="decimal" placeholder="35,00" required />
            <TextField label="Duração (minutos)" name="duracao" type="number" inputMode="numeric" defaultValue={30} required />
            <SelectField label="Oferecer?" name="ativo" options={YES_NO} />
          </SetupForm>
        </>
      )}
    </div>
  );
}

function DaysOff({ setup, today }: { setup: OwnerSetup; today: string }) {
  const barberOptions = profilesOf(setup);
  return (
    <div className="flex flex-col gap-6">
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
    </div>
  );
}
