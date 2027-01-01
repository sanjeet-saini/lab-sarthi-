import { footerGroups } from "@/lib/footer-groups";
import { MarketingHeader } from "./marketing-header";
import { AppLink } from "@/components/app-link";
import { ContactLinks } from "./contact-links";
import { Brand } from "./ui";
import { SiteSearch } from "./marketing-interactions";
import { SiteNavLink } from "./site-nav-link";
import { features, guidePages } from "@/lib/marketing-content";
import { reportSamples } from "@/lib/report-samples";
import { marketingConfig as config } from "@/lib/marketing-config";
import "./marketing-refresh.css";

const preview = process.env.NEXT_PUBLIC_FRONTEND_PREVIEW === "true";
const demoWhatsApp = "https://wa.me/918800567676?text=Namaste%2C%20mujhe%20Lab%20Sarthi%20ka%20demo%20chahiye.";
export function MarketingShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="marketing-page public-site">
      <MarketingHeader>
        <nav aria-label="Product navigation">
          <details className="site-menu" name="site-menu">
            <summary>Features</summary>
            <div className="site-menu-panel">
              <AppLink href="/features">
                All features
              </AppLink>
              <SiteSearch
                label="Search features"
                links={features.map((f) => ({
                  href: `/features/${f.slug}`,
                  title: f.title,
                }))}
              />
            </div>
          </details>
          <details className="site-menu" name="site-menu">
            <summary>Report formats</summary>
            <div className="site-menu-panel">
              <AppLink href="/report-formats">
                All report formats
              </AppLink>
              <SiteSearch
                label="Search report formats"
                links={reportSamples.map((r) => ({
                  href: `/report-formats/${r.slug}-report-format`,
                  title: r.title,
                }))}
              />
            </div>
          </details>
          <SiteNavLink href="/pricing">Pricing</SiteNavLink>
          <SiteNavLink href="/resources" match={guidePages.map((g) => g.path)}>Resources</SiteNavLink>
        </nav>
        <div className="site-header-actions">
          <AppLink className="button" href={demoWhatsApp}>WhatsApp</AppLink>

          <AppLink href={config.appUrl}>
            Login
          </AppLink>
          <AppLink
            className="button primary"
            href={preview?"/demo":config.appUrl+"/signup"}
          >
            {preview?"Book a demo":"Start free trial"}
          </AppLink>
        </div>
      </MarketingHeader>
      <main id="main-content">{children}</main>
      <section className="site-cta">
        <div>

          <h2>See how one patient case moves through your lab.</h2>
          <p>
            Founding labs welcome. See the workflow with your team and plan your first patient case.
          </p>
        </div>
        <AppLink
          className="button primary"
          href="/demo"
        >
          Book a demo ↗
        </AppLink><AppLink href={demoWhatsApp}>WhatsApp</AppLink>
      </section>
      <nav className="phone-bar glass" aria-label="Quick contact">
        <AppLink className="button primary" href={preview?"/demo":config.appUrl+"/signup"}>{preview?"Book a demo":"Start free trial"}</AppLink>
        <AppLink className="button" href={demoWhatsApp}>WhatsApp</AppLink>
      </nav>
      <footer className="site-footer">
        <div>
          <AppLink
            href="/"
            aria-label="Lab Sarthi home"
          >
            <Brand />
          </AppLink>
          <p>Built by Tech Guru IT Solutions.</p>
          <ContactLinks />
        </div>
        <nav className="site-footer-groups" aria-label="Site links">
          {footerGroups.map((group) => (
            <div key={group.title}>
              <h2>{group.title}</h2>
              <ul>
                {group.links.map(([href, label]) => (
                  <li key={href}><AppLink href={href}>{label}</AppLink></li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      </footer>
    </div>
  );
}
