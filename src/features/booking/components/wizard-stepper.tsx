export type StepId = "servico" | "profissional" | "horario" | "confirmar";

const STEPS: { id: StepId; label: string }[] = [
  { id: "servico", label: "Serviço" },
  { id: "profissional", label: "Profissional" },
  { id: "horario", label: "Data e hora" },
  { id: "confirmar", label: "Confirmação" },
];

/** Where the customer is: a bar per step and the step names; the current one is marked for screen readers. */
export function Stepper({ current, skipBarber }: { current: StepId; skipBarber: boolean }) {
  const steps = skipBarber ? STEPS.filter((s) => s.id !== "profissional") : STEPS;
  const index = Math.max(0, steps.findIndex((s) => s.id === current));
  return (
    <nav aria-label="Etapas da reserva" className="flex flex-col gap-2">
      <p className="text-sm text-muted">
        Etapa {index + 1} de {steps.length}
      </p>
      <ol className="grid gap-2" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
        {steps.map((s, i) => (
          <li key={s.id} aria-current={i === index ? "step" : undefined} className="flex min-w-0 flex-col gap-1.5">
            <span aria-hidden="true" className={`h-1.5 rounded-[3px] ${i <= index ? "bg-primary" : "bg-border"}`} />
            <span className={`text-xs leading-4 ${i === index ? "font-semibold text-foreground" : "text-muted"}`}>{s.label}</span>
          </li>
        ))}
      </ol>
    </nav>
  );
}
