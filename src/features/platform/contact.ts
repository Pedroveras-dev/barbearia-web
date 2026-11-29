import { formatBrPhone } from "@/lib/br-phone";
import type { SiteEnv } from "@/lib/site-env";

/**
 * Contact of the platform team (pure). Only what PLATFORM_CONTACT_* holds; with
 * nothing configured the page shows no contact at all (Jp, 29/11/2026).
 */
export type PlatformContactLink = { kind: "whatsapp" | "email"; label: string; display: string; href: string };

export function platformContactLinks(contact: SiteEnv["contact"]): PlatformContactLink[] {
  const links: PlatformContactLink[] = [];
  const whatsapp = contact.whatsapp ? formatBrPhone(contact.whatsapp) : null;
  if (contact.whatsapp && whatsapp) links.push({ kind: "whatsapp", label: "WhatsApp", display: whatsapp, href: `https://wa.me/${contact.whatsapp}` });
  if (contact.email) links.push({ kind: "email", label: "E-mail", display: contact.email, href: `mailto:${contact.email}` });
  return links;
}
