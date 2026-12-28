import { expect, type Page } from "@playwright/test";

export async function assertLinkTargets(page: Page) {
  const hosts = [process.env.APP_URL, process.env.SITE_URL, ...(process.env.E2E_MARKETING_HOSTS ?? process.env.MARKETING_HOSTS ?? "").split(",")].flatMap(value => {
    const host = value?.trim();
    if (!host) return [];
    const url = URL.parse(host.includes("://") ? host : `https://${host}`);
    return url ? [url.hostname] : [];
  });
  const problems = await page.locator("a[href]").evaluateAll((links, configured) => links.flatMap(link => {
    const href = link.getAttribute("href")!;
    const url = new URL(href, location.href);
    const documentLink =
      link.hasAttribute("download") ||
      /(?:\.pdf(?:[?#]|$)|\/pdf(?:[?#]|$)|\/api\/wallet\/export(?:[?#]|$)|\/api\/print\/|\/api\/settings\/preview(?:[?#]|$))/i.test(
        href,
      );
    const internal = [location.hostname, "labsarthi.in", "www.labsarthi.in", "app.labsarthi.in", ...configured];
    const external = ["http:", "https:"].includes(url.protocol) && !internal.includes(url.hostname);
    const consent = location.pathname === "/signup" && !!link.closest("form .terms-check") && ["/terms", "/privacy"].includes(url.pathname);
    const blank = link.getAttribute("target") === "_blank";
    if (documentLink || external || consent) return blank && (link.getAttribute("rel") ?? "").split(/\s+/).includes("noopener") ? [] : [`Unsafe external/document link: ${href}`];
    return link.hasAttribute("target") ? [`Internal link opens a tab: ${href}`] : [];
  }), hosts);
  expect(problems).toEqual([]);
}

/** Structural checks supplement the interaction tests; no success screenshots. */
export async function layoutIssues(page: Page) {
  return page.evaluate(() => {
    const issues: string[] = [];
    if (document.documentElement.scrollWidth > document.documentElement.clientWidth + 1) issues.push(`Horizontal overflow ${document.documentElement.scrollWidth}/${document.documentElement.clientWidth}`);
    const controls = Array.from(document.querySelectorAll<HTMLElement>("a[href],button,input:not([type=hidden]),textarea,summary"));
    const visible = controls.filter(el => {
      if (el.closest('[aria-hidden="true"]')) return false;
      if (!el.checkVisibility({checkOpacity:true,checkVisibilityCSS:true})) return false;
      const closed = el.closest("details:not([open])");
      if (closed && !closed.querySelector(":scope > summary")?.contains(el)) return false;
      const r = el.getBoundingClientRect(), css = getComputedStyle(el);
      return r.width > 0 && r.height > 0 && css.visibility !== "hidden" && css.display !== "none" && r.right > 0 && r.left < innerWidth;
    });
    for (const el of visible) {
      const r = el.getBoundingClientRect();
      const label = (el.textContent?.trim() || el.getAttribute("aria-label") || el.getAttribute("name") || el.tagName).slice(0, 65);
      const target = el instanceof HTMLInputElement && ["checkbox", "radio"].includes(el.type) ? el.closest("label")?.getBoundingClientRect() ?? r : r;
      if (target.height < 43.5 || target.width < 43.5) issues.push(`Small target ${label}: ${Math.round(target.width)}x${Math.round(target.height)}`);
      if ((r.left < -1 || r.right > innerWidth + 1) && !el.closest(".table-wrap")) issues.push(`Clipped control ${label}`);
    }
    const inViewport = visible.filter(el => {const r=el.getBoundingClientRect();return r.bottom>0&&r.top<innerHeight;});
    for (let i = 0; i < inViewport.length; i++) for (let j = i + 1; j < inViewport.length; j++) {
      const a = inViewport[i], b = inViewport[j];
      if (a.contains(b) || b.contains(a)) continue;
      const x = a.getBoundingClientRect(), y = b.getBoundingClientRect();
      if (Math.min(x.right,y.right)-Math.max(x.left,y.left)>2 && Math.min(x.bottom,y.bottom)-Math.max(x.top,y.top)>2)
        issues.push(`Overlapping controls: ${(a.textContent || a.getAttribute("aria-label") || a.tagName).trim().slice(0,40)} / ${(b.textContent || b.getAttribute("aria-label") || b.tagName).trim().slice(0,40)}`);
    }
    return [...new Set(issues)];
  });
}
