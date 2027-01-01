import { MarketingFrame } from "@/components/marketing-frame";
import { JsonLd } from "@/components/marketing-content";
import { marketingConfig } from "@/lib/marketing-config";
export default function MarketingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <MarketingFrame>
      <JsonLd
        value={{
          "@context": "https://schema.org",
          "@type": "Organization",
          name: "Lab Sarthi",
          url: marketingConfig.origin,
          email: marketingConfig.supportEmail,
          telephone: marketingConfig.phone,
          address: marketingConfig.address,
          parentOrganization: {
            "@type": "Organization",
            name: "Tech Guru IT Solutions",
          },
        }}
      />
      {children}
    </MarketingFrame>
  );
}
