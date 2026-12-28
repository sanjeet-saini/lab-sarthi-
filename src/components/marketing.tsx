import { HomeContent } from "./marketing-content";
import {
  DEFAULT_PRICING_SLABS,
  DEFAULT_TRIAL_CREDIT_PAISE,
} from "@/lib/pricing";
export function Marketing() {
  return (
    <HomeContent
      slabs={DEFAULT_PRICING_SLABS}
      trialCreditPaise={String(DEFAULT_TRIAL_CREDIT_PAISE)}
    />
  );
}
