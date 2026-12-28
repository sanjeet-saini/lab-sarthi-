import { tenantBrand } from "@/lib/tenant-brand";
import type { Metadata } from "next";
import "./globals.css";
import {MobileStartup} from "@/components/mobile-install";
import {NativeStartup} from "@/components/native-mobile";
import { LinkHostProvider } from "@/components/app-link";
export const metadata: Metadata = {
  title: tenantBrand.name || "Lab Sarthi | Your lab, in flow",
  ...(tenantBrand.logo ? {icons:{icon:tenantBrand.logo}} : {}),
  description: "A clear, connected workspace for your pathology lab.",
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const configured = [process.env.APP_URL, process.env.SITE_URL, ...(process.env.MARKETING_HOSTS ?? "").split(",")];
  const hosts = configured.flatMap(value => {
    const host = value?.trim();
    if (!host) return [];
    const url = URL.parse(host.includes("://") ? host : `https://${host}`);
    return url ? [url.hostname] : [];
  });
  return (
    <html lang="en" suppressHydrationWarning>
      <body><MobileStartup/><NativeStartup/><LinkHostProvider hosts={hosts}>{children}</LinkHostProvider></body>
    </html>
  );
}
