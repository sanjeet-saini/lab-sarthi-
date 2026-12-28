import type { Metadata } from "next";
import { marketingConfig } from "./marketing-config";
export function marketingMetadata(
  path: string,
  title: string,
  description: string,
): Metadata {
  description += " Pricing starts at ₹1 per report.";
  const url = marketingConfig.origin + path;
  return {
    title: title + " | Lab Sarthi",
    description,
    alternates: { canonical: url },
    openGraph: {
      title: title + " | Lab Sarthi",
      description,
      url,
      siteName: "Lab Sarthi",
      type: "website",
      locale: "en_IN",
    },
    twitter: { card: "summary", title: title + " | Lab Sarthi", description },
  };
}
