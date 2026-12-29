import {createRoot} from "react-dom/client";
import {MarketingShell} from "../../src/components/marketing-shell";
import {HomeContent, PricingContent, ContentPage} from "../../src/components/marketing-content";
import {DEFAULT_PRICING_SLABS, DEFAULT_TRIAL_CREDIT_PAISE} from "../../src/lib/pricing";
import {publicPaths} from "../../src/lib/marketing-content";
import {reportSamples} from "../../src/lib/report-samples";

const paths = new Set([...publicPaths, ...reportSamples.map(r => "/report-formats/" + r.slug + "-report-format")]);
const page = new URLSearchParams(location.search).get("page") || "/";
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
  event.preventDefault();
  event.stopImmediatePropagation();
  document.querySelector<HTMLDialogElement>("dialog#preview-notice")?.showModal();
}, true);
const content = page === "/" ? <HomeContent {...props}/> : page === "/pricing" ? <PricingContent {...props}/> : paths.has(page) ? <ContentPage path={page}/> : <section className="site-cta"><h1>Frontend preview</h1><p>Account access is available in the full application.</p><a href="/">Back to homepage</a></section>;
createRoot(document.getElementById("root")!).render(<MarketingShell>{content}</MarketingShell>);
