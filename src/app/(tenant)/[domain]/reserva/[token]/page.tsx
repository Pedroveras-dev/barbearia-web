import type { Metadata } from "next";
import { connection } from "next/server";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { LoadingFallback } from "@/components/ui/loading-fallback";
import { Notice } from "@/components/ui/notice";
import { loadManagedBooking, loadRescheduleView, ManageBooking, ReschedulePanel, shopUrl } from "@/features/booking";
import { addressLine, getShopBranding, ShopFooter, ShopHeader, StaffEntry } from "@/features/branding";
import { TextBackLink } from "@/components/ui/text-back-link";
import { bookingNoticeMessage, whatsappLink } from "@/lib/whatsapp";
import { loadCheckout, PixCheckout } from "@/features/payments";
import { getCurrentShop } from "@/features/shops";
import { formatBrl } from "@/lib/money";
import { buildMetadata } from "@/server/seo";

type Props = PageProps<"/[domain]/reserva/[token]">;

// Private link: never indexed (X-Robots-Tag from the proxy too) and never cached.
export const metadata: Metadata = buildMetadata({ page: { kind: "private", title: "Sua reserva" }, host: "", path: "/reserva" });

export default function ManagedBookingPage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={<LoadingFallback label="Carregando reserva…" />}>
      <Managed params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function Managed({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const { domain, token } = await params;
  await connection(); // the request's own clock (Vercel: "unstable value new Date()")
  const shop = await getCurrentShop(domain);
  if (!shop) notFound();
  const [{ theme, content }, loaded] = await Promise.all([getShopBranding(shop), loadManagedBooking(shop, token)]);
  const search = await searchParams;
  const flag = (key: string) => search[key] === "1";
  const cancelled = flag("cancelada");
  const now = new Date();
  const wanted = typeof search.data === "string" && /^\d{4}-\d{2}-\d{2}$/.test(search.data) ? search.data : null;
  const reschedule = loaded ? await loadRescheduleView(shop, loaded.booking, flag("remarcar"), wanted, now) : null;
  const link = loaded ? await shopUrl(shop, `/reserva/${token}`) : null;
  const checkout = loaded?.view.awaitingPayment ? await loadCheckout(shop, loaded.booking, now) : null;

  return (
    <>
      <ShopHeader name={shop.name} monogram={theme.monogram} shopId={shop.id}>
        <StaffEntry />
      </ShopHeader>
      {/* Figma C9–C11: main pt 16, pb 48, gap 32. */}
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-4 pt-4 pb-12">
        <TextBackLink href="/" label="Voltar para o início" />
        <h1 className="font-urbano text-urbano-title font-bold">Sua reserva</h1>
        {!loaded ? (
          <Notice tone="error">Reserva não encontrada. Confira se o endereço foi copiado inteiro.</Notice>
        ) : (
          <>
            {checkout?.kind === "pix" ? (
              <PixCheckout qrCode={checkout.qrCode} amountLabel={formatBrl(checkout.amountCents)} expiresAt={checkout.expiresAt.toISOString()} serverNow={now.toISOString()} />
            ) : null}
            {checkout?.kind === "unavailable" ? (
              <Notice tone="error">Não foi possível gerar o Pix agora. O horário continua guardado até o fim do prazo; recarregue a página em instantes.</Notice>
            ) : null}
            {checkout?.kind === "expired" ? <Notice tone="error">O prazo para pagar o sinal terminou e o horário foi liberado.</Notice> : null}
            {flag("remarcada") ? <Notice tone="success">Reserva remarcada. Os dados abaixo já são os do novo horário.</Notice> : null}
            <ManageBooking
              token={token}
              view={loaded.view}
              cancelledNow={cancelled}
              notifyShop={content.whatsapp ? whatsappLink(content.whatsapp, bookingNoticeMessage({ shopName: shop.name, when: loaded.view.when, service: loaded.view.service, barber: loaded.view.barber, customerName: null })) : null}
              link={link}
            >
              {reschedule ? <ReschedulePanel token={token} view={reschedule} hasDeposit={loaded.booking.depositCents !== null} /> : null}
            </ManageBooking>
          </>
        )}
      </main>
      <ShopFooter name={shop.name} line={addressLine(content.address)} />
    </>
  );
}
