import { buttonClasses, ButtonLink } from "@/components/ui/button";
import { walkInMessage, whatsappLink } from "@/lib/whatsapp";
import type { ShopId } from "@/server/db/shop-id";

import { isBookingOpen } from "../server/booking-open";

/**
 * Home calls to action, fixed to the bottom of the screen so booking is one
 * tap away wherever the visitor scrolled (common booking-app pattern):
 * book online, and talk to the shop on WhatsApp (the visitor's own app opens
 * with a message ready; nothing is sent by the system). Rendered in its own
 * Suspense boundary: the agenda check never delays the rest of the page.
 */
export async function HomeActions({ shopId, shopName, whatsapp }: { shopId: ShopId; shopName: string; whatsapp: string | null }) {
  const bookingOpen = await isBookingOpen(shopId);
  const chat = whatsapp ? whatsappLink(whatsapp, walkInMessage(shopName)) : null;
  if (!bookingOpen && !chat) return null;
  return (
    <>
      <nav aria-label="Ações" data-tabbar="" className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-background/95 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] backdrop-blur">
        <div className="mx-auto flex max-w-3xl gap-2 whitespace-nowrap">
          {bookingOpen ? (
            <div className="flex min-w-0 flex-1 [&>a]:w-full [&>a]:px-3">
              <ButtonLink href="/reservar" size="lg">
                Reservar horário
              </ButtonLink>
            </div>
          ) : null}
          {chat ? (
            <a href={chat} target="_blank" rel="noopener noreferrer" className={buttonClasses("secondary", "lg", bookingOpen ? "shrink-0 px-4" : "flex-1")}>
              <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5" fill="currentColor">
                <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.6.8-.8 1-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6a2.7 2.7 0 0 0 1.8-1.3 2.2 2.2 0 0 0 .1-1.3c0-.1-.2-.2-.4-.3z" />
              </svg>
              WhatsApp
              <span className="sr-only">(abre o WhatsApp)</span>
            </a>
          ) : null}
        </div>
      </nav>
    </>
  );
}
