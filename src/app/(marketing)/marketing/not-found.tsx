import { AppLink } from "@/components/app-link";
export default function MarketingNotFound() {
  return (
    <section className="site-intro">
      <span className="eyebrow">LAB SARTHI · 404</span>
      <h1>This page has moved out of flow.</h1>
      <p>
        Find your way back to the product, pricing or sample report library.
      </p>
      <AppLink className="button primary" href="/">
        Lab Sarthi home ↗
      </AppLink>
    </section>
  );
}
