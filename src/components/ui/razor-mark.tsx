/**
 * The product mark (Jp, 17/12/2026): a stylized open straight razor — broad
 * blade with a straight spine, rounded toe and curved edge, the pivot and the
 * long tilted handle. Plain paths in a 64×64 box (centered by OFFSET), so the
 * same drawing serves the header (CSS colors) and the app icon (explicit).
 */
export const RAZOR = {
  offset: "translate(-2 -3.6)",
  blade: "M21 23.5 C31 19.5 44 16.6 53.5 15.6 C58 15.2 60.6 18 60 22 C59.2 27 55.5 30.6 49.5 31.4 C40 32.6 30.5 32.4 22.5 31.2 L14.5 29 C12.6 28.4 12.8 25.8 14.6 25.3 Z",
  edge: "M25 29.6 C34 30.6 43 30.4 50 29.3",
  handle: "M15.2 30.6 C12.4 38.5 9.6 46 8 52 C7.4 54.8 10.6 56.2 12 53.8 C15 47.4 18 39.8 20.6 32.2 Z",
  pivot: { cx: 17.6, cy: 28.8, r: 2.8 },
} as const;

export function RazorMark({ className = "size-7", color = "currentColor", cut = "var(--color-primary)" }: { className?: string; color?: string; cut?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 64 64" className={className}>
      <g transform={RAZOR.offset}>
        <path d={RAZOR.handle} fill={color} />
        <path d={RAZOR.blade} fill={color} />
        <path d={RAZOR.edge} stroke={cut} strokeWidth={1.5} strokeLinecap="round" fill="none" />
        <circle cx={RAZOR.pivot.cx} cy={RAZOR.pivot.cy} r={RAZOR.pivot.r} fill={cut} />
      </g>
    </svg>
  );
}
