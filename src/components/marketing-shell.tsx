import { MarketingHeader } from "./marketing-header";
import { AppLink } from "@/components/app-link";
import { ContactLinks } from "./contact-links";
import { Brand } from "./ui";
import { SiteSearch } from "./marketing-interactions";
import { SiteNavLink } from "./site-nav-link";
import { features, guidePages, publicPaths } from "@/lib/marketing-content";
import { reportSamples } from "@/lib/report-samples";
import { marketingConfig as config } from "@/lib/marketing-config";
import "./marketing-refresh.css";

const demoWhatsApp = "https://wa.me/918800567676?text=Namaste%2C%20mujhe%20Lab%20Sarthi%20ka%20demo%20chahiye.";
type FooterLink = [href: string, label: string];
const helpLinks: FooterLink[] = [
  ["/pricing", "Pricing"],
  ["/pricing/custom", "Custom pricing"],
  ["/resources", "All resources"],
  ...guidePages.map((g): FooterLink => [g.path, g.title]),
  ["/faq", "Common questions"],
  ["/demo", "Book a demo"],
];
const companyLabels: Record<string, string> = {
  "/about": "About us",
  "/locations": "Locations",
  "/contact": "Contact",
  "/privacy": "Privacy policy",
  "/terms": "Terms",
  "/refund-policy": "Refund policy",
  "/security": "Security",
};
const helpPaths = new Set(helpLinks.map(([href]) => href));
const footerGroups: { title: string; links: FooterLink[] }[] = [
  {
    title: "Product",
    links: [
      ["/features", "All features"],
      ...features.map((f): FooterLink => [`/features/${f.slug}`, f.title]),
    ],
  },
  {
    title: "Report formats",
    links: [
      ["/report-formats", "All report formats"],
      ...reportSamples.map((s): FooterLink => [`/report-formats/${s.slug}-report-format`, s.title]),
    ],
  },
  { title: "Resources", links: helpLinks },
  {
    title: "Company",
    // Any public page without a group of its own lands here, so none loses its footer link.
    links: [
      ...publicPaths
        .filter((p) => p !== "/" && p !== "/report-formats" && !p.startsWith("/features") && !helpPaths.has(p))
        .map((p): FooterLink => [p, companyLabels[p] ?? p.split("/").at(-1)!.replaceAll("-", " ")]),
      [config.appUrl, "Login"],
    ],
  },
];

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
          {config.phone && (
            <AppLink href={config.phoneHref}>
              {config.phone}
            </AppLink>
          )}
          <AppLink className="button" href={demoWhatsApp}>WhatsApp</AppLink>

          <AppLink href={config.appUrl}>
            Login
          </AppLink>
          <AppLink
            className="button primary"
            href={`${config.appUrl}/signup`}
          >
            Start free trial
          </AppLink>
        </div>
      </MarketingHeader>
      <main id="main-content">{children}</main>
      <section className="site-cta">
        <div>

          <h2>Make room for a clearer working day.</h2>
          <p>
            Founding labs welcome. See the workflow with your team and plan your first patient case.
          </p>
        </div>
        <AppLink
          className="button primary"
          href="/demo"
        >
          Book a demo ↗
        </AppLink>
      </section>
      <nav className="phone-bar glass" aria-label="Quick contact">
        <AppLink className="button primary" href={config.appUrl + "/signup"}>Start free trial</AppLink>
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
