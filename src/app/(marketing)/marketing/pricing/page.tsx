import { PricingContent } from "@/components/marketing-content";
import { getPublicPricing } from "@/server/marketing";
import { marketingMetadata } from "@/lib/marketing-metadata";
export const dynamic = "force-dynamic";
export const metadata = marketingMetadata(
  "/pricing",
  "Monthly volume pricing per report",
  "See Lab Sarthi’s marginal report-volume slabs, calculate monthly charges and understand wallet credit, GST and refunds. Every available feature is included.",
);
export default async function PricingPage() {
  return <PricingContent {...await getPublicPricing()} />;
}
