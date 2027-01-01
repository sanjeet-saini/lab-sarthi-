import { features, guidePages, publicPaths } from "@/lib/marketing-content";
import { reportSamples } from "@/lib/report-samples";
import { marketingConfig as config } from "@/lib/marketing-config";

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
export const footerGroups: { title: string; links: FooterLink[] }[] = [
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

