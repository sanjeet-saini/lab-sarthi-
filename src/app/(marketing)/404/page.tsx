import { AppLink } from "@/components/app-link";
import { PageIntro } from "@/components/marketing-content";
import { marketingMetadata } from "@/lib/marketing-metadata";
export const metadata = {
  ...marketingMetadata(
    "/404",
    "Page not found",
    "Find your way back to Lab Sarthi's features, pricing and laboratory resources.",
  ),
  robots: { index: false, follow: true },
};
// The reserved /404 path sets the status before layouts begin streaming.
export default function MarketingNotFound() {
  return (
    <>
      <PageIntro
        eyebrow="LAB SARTHI · 404"
        title="We couldn’t find that page."
        description="The address may have changed. Choose a destination below to continue."
      />
      <section className="site-section">
        <div className="form-actions">
          <AppLink className="button primary" href="/">
            Return home
          </AppLink>
          <AppLink className="button" href="/features">
            Explore features
          </AppLink>
          <AppLink className="button" href="/contact">
            Contact us
          </AppLink>
        </div>
      </section>
    </>
  );
}
