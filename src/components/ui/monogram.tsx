/** Shop mark built from validated initials (no uploaded logo in this phase). */
export function Monogram({ text, size = "md" }: { text: string; size?: "md" | "xl" }) {
  const box = size === "xl" ? "size-20 text-3xl" : "size-11 text-lg";
  return (
    <span aria-hidden="true" className={`inline-flex shrink-0 items-center justify-center rounded-card bg-primary font-bold tracking-tight text-on-primary ${box}`}>
      {text}
    </span>
  );
}
