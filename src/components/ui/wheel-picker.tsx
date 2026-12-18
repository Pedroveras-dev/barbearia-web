"use client";

import { useEffect, useId, useRef } from "react";

export type WheelOption = { value: string; label: string };

const ITEM = 56; // px per row: a 56 px touch target (barber panel)
const VISIBLE = 5;
const PAD = ((VISIBLE - 1) / 2) * ITEM;

/**
 * Digital "slide, don't type" picker (Jp, 17/12/2026), like a phone alarm
 * wheel: the value that stops in the middle band is the chosen one.
 *
 * Underneath it is a plain radio group, so arrow keys, screen readers and
 * pages without JavaScript keep working: the list scrolls and each row is a
 * radio. JavaScript only snaps the scroll to the checked row and checks the
 * row that stops in the middle.
 */
export function WheelPicker({ name, legend, options, defaultValue, hint }: { name: string; legend: string; options: WheelOption[]; defaultValue?: string; hint?: string }) {
  const list = useRef<HTMLUListElement>(null);
  const settle = useRef<number | undefined>(undefined);
  const hintId = useId();
  const initial = Math.max(0, options.findIndex((o) => o.value === defaultValue));

  useEffect(() => {
    if (list.current) list.current.scrollTop = initial * ITEM;
  }, [initial]);

  const reduced = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const scrollTo = (index: number) => list.current?.scrollTo({ top: index * ITEM, behavior: reduced() ? "auto" : "smooth" });

  const onScroll = () => {
    window.clearTimeout(settle.current);
    settle.current = window.setTimeout(() => {
      const el = list.current;
      if (!el) return;
      const index = Math.min(options.length - 1, Math.max(0, Math.round(el.scrollTop / ITEM)));
      const radio = el.querySelectorAll<HTMLInputElement>("input[type=radio]")[index];
      if (radio && !radio.checked) {
        radio.checked = true;
        radio.dispatchEvent(new Event("change", { bubbles: true }));
      }
    }, 110);
  };

  return (
    <fieldset className="flex flex-col gap-2" aria-describedby={hint ? hintId : undefined}>
      <legend className="pb-1 font-semibold">{legend}</legend>
      {hint ? (
        <p id={hintId} className="text-sm text-muted">
          {hint}
        </p>
      ) : null}
      <div className="relative mx-auto w-full max-w-60">
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 rounded-ui border-2 border-foreground bg-surface" style={{ top: PAD, height: ITEM }} />
        <ul
          ref={list}
          onScroll={onScroll}
          className="relative snap-y snap-mandatory overflow-y-auto overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          style={{ height: ITEM * VISIBLE, paddingBlock: PAD, maskImage: "linear-gradient(transparent, #000 30%, #000 70%, transparent)" }}
        >
          {options.map((option, i) => (
            <li key={option.value} className="snap-center" style={{ height: ITEM }}>
              <label className="flex h-full cursor-pointer items-center justify-center text-2xl tabular-nums has-[:checked]:text-3xl has-[:checked]:font-semibold has-[:focus-visible]:outline-[3px] has-[:focus-visible]:outline-solid has-[:focus-visible]:outline-focus has-[:focus-visible]:-outline-offset-4 rounded-ui">
                <input
                  type="radio"
                  name={name}
                  value={option.value}
                  defaultChecked={i === initial}
                  required
                  className="sr-only"
                  onChange={() => scrollTo(i)}
                />
                {option.label}
              </label>
            </li>
          ))}
        </ul>
      </div>
    </fieldset>
  );
}
