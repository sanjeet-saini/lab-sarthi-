import {FeatureFrame,PublicPageFrame} from "../../src/components/concept-home/chrome";
import seo from "./seo.json";
import {createRoot} from "react-dom/client";
import {flushSync} from "react-dom";
import {MarketingShell} from "../../src/components/marketing-shell";
import {HomeContent, PricingContent, ContentPage} from "../../src/components/marketing-content";
import {DEFAULT_PRICING_SLABS, DEFAULT_TRIAL_CREDIT_PAISE} from "../../src/lib/pricing";
import {publicPaths} from "../../src/lib/marketing-content";
import {reportSamples} from "../../src/lib/report-samples";

const paths = new Set([...publicPaths, ...reportSamples.map(r => "/report-formats/" + r.slug + "-report-format")]);
const page = new URLSearchParams(location.search).get("page") || "/";
const metadata = seo.find(entry => entry.path === page);
if (metadata) {
  document.title = metadata.title;
  const description = document.createElement("meta");
  description.name = "description";
  description.content = metadata.description;
  const canonical = document.createElement("link");
  canonical.rel = "canonical";
  canonical.href = metadata.canonical;
  document.head.append(description, canonical);
}
const props = {slabs: DEFAULT_PRICING_SLABS, trialCreditPaise: String(DEFAULT_TRIAL_CREDIT_PAISE)};
function prepareLink(anchor: HTMLAnchorElement) {
  const href = anchor.getAttribute("href") || "";
  if (!href.startsWith("/") && !/^https:\/\/(?:app\.|www\.)?labsarthi\.in(?:\/|$)/.test(href)) return;
  const url = new URL(href, "https://labsarthi.in");
  const pagePath = url.hostname === "app.labsarthi.in" ? "/preview-info" : url.pathname;
  anchor.href = (pagePath === "/" ? "./" : "?page=" + encodeURIComponent(pagePath)) + url.hash;
}
new MutationObserver(records => {
  for (const record of records) for (const node of record.addedNodes) {
    if (!(node instanceof Element)) continue;
    if (node instanceof HTMLAnchorElement) prepareLink(node);
    node.querySelectorAll("a").forEach(prepareLink);
  }
}).observe(document.body, {childList:true, subtree:true});
document.addEventListener("submit", event => {
  if (event.target instanceof HTMLFormElement && (event.target.id === "enquiry" || event.target.matches(".site-form"))) return;
  event.preventDefault();
  event.stopImmediatePropagation();
  document.querySelector<HTMLDialogElement>("dialog#preview-notice")?.showModal();
}, true);
const content = page === "/" ? <HomeContent {...props}/> : page === "/pricing" ? <PricingContent {...props}/> : paths.has(page) ? <ContentPage path={page}/> : <section className="ls-wrap case-cost"><div><h1>Frontend preview</h1><p>Explore the public site with a fictional case. Account access is available in the full application.</p></div><div className="task-sheet"><h2>What you can try</h2><p>Follow the specimen, open a sample report, or estimate your monthly report charges. Preview forms do not send enquiries.</p><a className="button primary" href="/demo">Book a demo</a> <a className="button" href="/">Back to homepage</a></div></section>;
// Paint synchronously so page-to-page transitions capture real content.
flushSync(() => createRoot(document.getElementById("root")!).render(page === "/" ? content : /^\/(?:features(?:\/|$)|about$)/.test(page) ? <FeatureFrame>{content}</FeatureFrame> : <PublicPageFrame directory={page === "/faq"}>{content}</PublicPageFrame>));
