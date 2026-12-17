import { buttonClasses, ButtonLink } from "@/components/ui/button";
import { walkInMessage, whatsappLink } from "@/lib/whatsapp";

/**
 * Home calls to action: book online, and talk to the shop on WhatsApp (the
 * visitor's own app opens with a message ready; nothing is sent by the system).
 */
export function HomeActions({ shopName, bookingOpen, whatsapp }: { shopName: string; bookingOpen: boolean; whatsapp: string | null }) {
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
