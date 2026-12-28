import { AppLink } from "@/components/app-link";
import { marketingConfig as contact } from "@/lib/marketing-config";
import { MessageCircle } from "lucide-react";
import { FloatingWhatsApp } from "./floating-whatsapp";
export function WhatsAppLink({ floating = false }: { floating?: boolean }) {
  if (!contact.whatsappHref) return null;
  if (floating) return <FloatingWhatsApp href={contact.whatsappHref} />;
  return (
    <AppLink
      href={contact.whatsappHref}
      className={floating ? "site-whatsapp-float" : "button"}
      aria-label={floating ? "Chat with Lab Sarthi on WhatsApp" : undefined}
    >
      <MessageCircle size={20} />
      <span>WhatsApp</span>
    </AppLink>
  );
}
export function ContactLinks() {
  return (
    <address className="site-contact-links">
      <AppLink href={`mailto:${contact.supportEmail}`}>
        {contact.supportEmail}
      </AppLink>
      {contact.phone && (
        <AppLink href={contact.phoneHref}>
          {contact.phone}
        </AppLink>
      )}
      <WhatsAppLink />
      <AppLink href={contact.mapHref}>
        {contact.address}
      </AppLink>
    </address>
  );
}
