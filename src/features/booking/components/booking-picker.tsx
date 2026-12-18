import Link from "next/link";

import { buttonClasses } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";

import { bookingHref } from "../contracts";
import type { BookingPage } from "../server/public";
import { BookingForm } from "./booking-form";
import { StaffBookingForm } from "./staff-booking-form";

/**
 * Public booking steps, driven by the URL (/reservar?barbeiro&servico&data):
 * 1. choose barber and service; 2. choose the day; 3. choose the time and confirm.
 */
export function BookingPicker({ page, staff = false, customerName = "" }: { page: BookingPage; staff?: boolean; customerName?: string }) {
  const base = staff ? "/painel/agenda/nova-reserva" : "/reservar";
  if (page.status === "off") {
    return staff ? (
      <Notice>Para reservar, ligue a agenda: cadastre os profissionais, os serviços e os preços em Agenda.</Notice>
    ) : (
      <Notice>A reserva on-line ainda não está disponível nesta barbearia. Fale com a barbearia pelos contatos da página inicial.</Notice>
    );
  }
  const { selected, barbers, deposit } = page;
  const depositNote = deposit
    ? `Para garantir o horário, pedimos um sinal de ${deposit.percent}% por Pix, pago em até ${deposit.holdMinutes} minutos. O sinal é descontado do preço no dia.`
    : null;

  return (
    <div className="flex flex-col gap-10">
      <section aria-labelledby="passo-servico" className="flex flex-col gap-4">
        <h2 id="passo-servico" className="scroll-mt-4 text-xl font-semibold">
          1. Profissional e serviço
        </h2>
        {barbers.map((barber) => (
          <div key={barber.barberId} className="flex flex-col gap-2">
            <h3 className="font-semibold">{barber.name}</h3>
            <ul className="flex flex-col gap-2">
              {barber.services.map((service) => {
                const current = selected?.barber.barberId === barber.barberId && selected.service.serviceId === service.serviceId;
                return (
                  <li key={service.serviceId}>
                    <Link
                      href={`${bookingHref({ barbeiro: barber.barberId, servico: service.serviceId }, base)}#passo-dia`}
                      aria-current={current ? "true" : undefined}
                      className={`flex min-h-14 flex-wrap items-center justify-between gap-2 rounded-ui border px-4 py-3 ${current ? "border-2 border-foreground bg-surface font-semibold" : "border-muted hover:bg-surface"}`}
                    >
                      <span>{service.name}</span>
                      <span className="flex items-baseline gap-3">
                        <span className="text-muted">{service.duration}</span>
                        <span className="font-semibold tabular-nums">{service.price}</span>
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </section>

      {selected ? (
        <>
          <section aria-labelledby="passo-dia" className="flex flex-col gap-4">
            <h2 id="passo-dia" className="scroll-mt-4 text-xl font-semibold">
              2. Dia
            </h2>
            <ul className="-mx-4 flex snap-x gap-2 overflow-x-auto px-4 pb-2">
              {selected.dates.map((d) => (
                <li key={d.value} className="shrink-0 snap-start">
                  <Link
                    href={`${bookingHref({ barbeiro: selected.barber.barberId, servico: selected.service.serviceId, data: d.value }, base)}#passo-horario`}
                    aria-current={d.value === selected.date ? "date" : undefined}
                    className={buttonClasses(d.value === selected.date ? "primary" : "secondary", "md", "capitalize")}
                  >
                    {d.label}
                  </Link>
                </li>
              ))}
            </ul>
          </section>
          <section aria-labelledby="passo-horario" className="flex flex-col gap-4">
            <h2 id="passo-horario" className="scroll-mt-4 text-xl font-semibold">
              {staff ? "3. Horário e dados do cliente" : "3. Horário e seus dados"}
            </h2>
            <p className="text-muted">
              {selected.service.name} com {selected.barber.name} · {selected.service.duration} · {selected.service.price}
            </p>
            {selected.slots.length === 0 ? (
              <Notice>Não há horários livres neste dia. Escolha outro dia acima.</Notice>
            ) : (
              staff ? (
                <StaffBookingForm key={selected.date} barberId={selected.barber.barberId} serviceId={selected.service.serviceId} date={selected.date} slots={selected.slots} />
              ) : (
                <BookingForm key={selected.date} barberId={selected.barber.barberId} serviceId={selected.service.serviceId} date={selected.date} slots={selected.slots} depositNote={depositNote} customerName={customerName} />
              )
            )}
          </section>
        </>
      ) : null}
    </div>
  );
}
