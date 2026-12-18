import { RazorMark } from "./razor-mark";

/**
 * The shop's mark when it has no uploaded logo: the stylized razor on the
 * shop's own color (Jp, 17/12/2026; it replaced the initials). `text` stays
 * as the accessible-free hook for callers; the mark is decorative.
 */
export function Monogram({ text, size = "md" }: { text: string; size?: "md" | "xl" }) {
  const box = size === "xl" ? "size-20" : "size-11";
  const mark = size === "xl" ? "size-14" : "size-8";
  return (
    <span aria-hidden="true" data-monogram={text} className={`inline-flex shrink-0 items-center justify-center rounded-card bg-primary text-on-primary ${box}`}>
      <RazorMark className={mark} />
    </span>
  );
}
