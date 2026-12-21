import type { PublicQueueView } from "../types";

/** One wording for the public thermometer and the panel (the state itself always comes from the T07 rule). */
export const STATE_LABEL: Record<PublicQueueView["state"], string> = {
  closed: "Fechado",
  stale: "Desatualizado",
  paused: "Pausa",
  empty: "Sem fila",
  normal: "Fila normal",
  full: "Fila cheia",
};

export function stateDetail(view: PublicQueueView): string {
  switch (view.state) {
    case "closed":
      return "Fora do horário de funcionamento.";
    case "stale":
      if (view.reason === "never") return "A barbearia ainda não informou a situação da fila.";
      if (view.reason === "expired") return "A última informação tem mais de 2 horas e não vale mais.";
      return "Não há informação válida no momento.";
    case "paused":
      return "Atendimento pausado no momento.";
    case "empty":
      return "Sem espera no momento.";
    case "normal":
    case "full":
      return view.calculated ? "Espera calculada pela fila de agora:" : "Espera informada pela barbearia:";
  }
}

export const STATE_EDGE: Record<PublicQueueView["state"], string> = {
  closed: "border-l-muted",
  stale: "border-l-muted",
  paused: "border-l-muted",
  empty: "border-l-success",
  normal: "border-l-success",
  full: "border-l-danger",
};
