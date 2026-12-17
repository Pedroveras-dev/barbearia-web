import { buttonClasses, ButtonLink } from "@/components/ui/button";
import { walkInMessage, whatsappLink } from "@/lib/whatsapp";
import type { ShopId } from "@/server/db/shop-id";

import { isBookingOpen } from "../server/booking-open";

/**
 * Home calls to action: book online, and talk to the shop on WhatsApp (the
 * visitor's own app opens with a message ready; nothing is sent by the system).
 * Rendered in its own Suspense boundary: the agenda check never delays the
 * rest of the home page (it waits for a public-read slot like the others).
 */
export async function HomeActions({ shopId, shopName, whatsapp }: { shopId: ShopId; shopName: string; whatsapp: string | null }) {
  const bookingOpen = await isBookingOpen(shopId);
  const chat = whatsapp ? whatsappLink(whatsapp, walkInMessage(shopName)) : null;
  if (!bookingOpen && !chat) return null;
  return (
    <div className="flex flex-wrap gap-3">
      {bookingOpen ? (
        <ButtonLink href="/reservar" size="lg">
          Reservar horário
        </ButtonLink>
      ) : null}
      {chat ? (
        <a href={chat} target="_blank" rel="noopener noreferrer" className={buttonClasses("secondary", "lg")}>
          Chamar no WhatsApp
        </a>
      ) : null}
    </div>
  );
}
