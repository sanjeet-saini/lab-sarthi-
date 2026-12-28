import { HomeContent } from "@/components/marketing-content";
import { getPublicPricing } from "@/server/marketing";
import { marketingMetadata } from "@/lib/marketing-metadata";
export const dynamic = "force-dynamic";
export const metadata = marketingMetadata(
  "/",
  "Pathology lab software for a clearer working day",
  "Connect patient registration, billing, samples, results and signed reports with Lab Sarthi. Every feature included with monthly report-volume pricing.",
);
export default async function MarketingPage() {
  return <HomeContent {...await getPublicPricing()} />;
}
