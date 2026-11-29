import type { ReactNode } from "react";

/** The six public states of the thermometer (labels as the shop pages show them, FILA.md). */
const QUEUE_STATES = ["Sem fila", "Fila normal", "Fila cheia", "Pausa", "Fechado", "Desatualizado"] as const;

/**
 * What Phase 1 delivers, and nothing else (Jp, 29/11/2026): no price, no
 * numbers, no testimonials, no feature of a later phase.
 */
export function PhaseOneFeatures() {
  return (
    <section aria-labelledby="primeira-fase" className="flex flex-col gap-6">
      <h2 id="primeira-fase" className="text-title font-semibold">
        O que a primeira fase entrega
      </h2>
      <ul className="flex flex-col">
        <Feature title="Um site para cada barbearia">
          Cada barbearia tem o próprio site na plataforma, com nome, logo, cor e textos dela, além do endereço, do contato e do horário de
          funcionamento. Feito primeiro para a tela do celular.
        </Feature>
        <Feature title="Vitrine de cortes">
          Os cortes que a barbearia publica, com filtro por categoria e fotos de antes e depois. Uma foto só aparece no site depois que a
          barbearia registra a autorização do cliente.
        </Feature>
        <Feature title="Termômetro da fila">
          <span className="flex flex-col gap-3">
            <span>
              Mostra a espera informada pela equipe. Cada informação vale por 120 minutos: depois disso, o site avisa que ela está
              desatualizada em vez de mostrar um número antigo.
            </span>
            <span className="sr-only">As seis situações possíveis são:</span>
            <span role="list" className="flex flex-wrap gap-2">
              {QUEUE_STATES.map((state) => (
                <span key={state} role="listitem" className="rounded-ui border border-border px-2.5 py-1 text-sm text-foreground">
                  {state}
                </span>
              ))}
            </span>
          </span>
        </Feature>
        <Feature title="Painel da equipe">
          Acesso com senha para o dono e os barbeiros. Os dois atualizam a fila; o dono também cuida dos cortes, das fotos, do logo e dos
          acessos dos barbeiros.
        </Feature>
      </ul>
    </section>
  );
}

function Feature({ title, children }: { title: string; children: ReactNode }) {
  return (
    <li className="flex flex-col gap-2 border-t border-border py-5 sm:grid sm:grid-cols-[14rem_1fr] sm:gap-6">
      <h3 className="text-lg font-semibold">{title}</h3>
      <p className="max-w-prose text-muted">{children}</p>
    </li>
  );
}
