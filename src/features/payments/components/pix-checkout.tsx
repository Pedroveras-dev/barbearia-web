"use client";

import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Notice } from "@/components/ui/notice";

type Props = { qrCode: string; amountLabel: string; expiresAt: string; serverNow: string };

/**
 * "Pix copia e cola" of the deposit. The countdown is anchored on the
 * server's clock (never the device's); when it ends the page reloads and the
 * server decides (the charge also expires at the provider at that instant).
 */
export function PixCheckout({ qrCode, amountLabel, expiresAt, serverNow }: Props) {
  // Time left by the server's clock at render; afterwards only the monotonic clock counts.
  const initialLeft = Math.max(0, new Date(expiresAt).getTime() - new Date(serverNow).getTime());
  const [left, setLeft] = useState(initialLeft);
  const [copied, setCopied] = useState<"ok" | "fail" | null>(null);

  useEffect(() => {
    const start = performance.now();
    const timer = window.setInterval(() => {
      const remaining = Math.max(0, initialLeft - (performance.now() - start));
      setLeft(remaining);
      if (remaining === 0) {
        window.clearInterval(timer);
        window.location.reload();
      }
    }, 1000);
    // Payment confirmed by the webhook shows up on the next check.
    const poll = window.setInterval(() => window.location.reload(), 20_000);
    return () => {
      window.clearInterval(timer);
      window.clearInterval(poll);
    };
  }, [initialLeft]);

  const minutes = Math.floor(left / 60_000);
  const seconds = Math.floor((left % 60_000) / 1000);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(qrCode);
      setCopied("ok");
    } catch {
      setCopied("fail");
    }
  };

  return (
    <section aria-labelledby="pix-pagar" className="flex flex-col gap-4">
      <h2 id="pix-pagar" className="text-[1.375rem] leading-7 font-semibold">
        Pague o sinal de {amountLabel} por Pix
      </h2>
      <p className="text-base">
        O horário fica guardado por mais{" "}
        <strong>
          {minutes} min {String(seconds).padStart(2, "0")} s
        </strong>
        . Copie o código abaixo e cole no aplicativo do seu banco, em “Pix copia e cola”. O valor do sinal é descontado do preço no dia.
      </p>
      <label htmlFor="pix-code" className="font-medium">
        Código Pix copia e cola
      </label>
      <textarea id="pix-code" readOnly value={qrCode} rows={4} className="w-full resize-none break-all rounded-ui border border-muted bg-background p-3 font-mono text-sm leading-5" onFocus={(e) => e.currentTarget.select()} />
      <Button type="button" size="lg" className="w-full" onClick={copy}>
        Copiar código Pix
      </Button>
      <div aria-live="polite">
        {copied === "ok" ? <Notice tone="success">Código copiado. Cole no aplicativo do banco.</Notice> : null}
        {copied === "fail" ? <Notice tone="error">Não foi possível copiar automaticamente. Selecione o código e copie.</Notice> : null}
      </div>
      <p className="text-sm text-muted">Depois de pagar, esta página se atualiza sozinha. Se o tempo acabar, o código deixa de valer e o horário é liberado.</p>
    </section>
  );
}
