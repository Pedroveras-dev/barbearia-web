/**
 * Suspense fallback of the streamed pages. With JavaScript off the streamed
 * content never replaces it, so it also says what to do (audit plan C1.9,
 * P-T07). Search engines get the full page anyway (Next waits for bots).
 */
export function LoadingFallback({ label = "Carregando…", className = "px-4 py-16" }: { label?: string; className?: string }) {
  return (
    <div className={`flex flex-col gap-2 ${className}`}>
      <p className="text-muted">{label}</p>
      <noscript>
        <p className="max-w-prose">Este site precisa do JavaScript ligado para mostrar o conteúdo. Ative o JavaScript no navegador e recarregue a página.</p>
      </noscript>
    </div>
  );
}
