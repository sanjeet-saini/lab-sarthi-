import { emailExamples } from "@/server/email/examples";
import { escapeHtml, renderEmail } from "@/server/email/layout";

export function GET(request: Request) {
  if (process.env.NODE_ENV === "production") return new Response(null, { status: 404 });
  const examples = Object.entries(emailExamples());
  const params = new URL(request.url).searchParams;
  const name = params.get("template");
  const headers = { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" };
  if (name !== null) {
    const example = examples.find(([key]) => key === name);
    if (!example) return new Response(null, { status: 404 });
    const { html, text } = renderEmail(example[1]);
    if (params.get("format") === "text") {
      return new Response(text, { headers: { ...headers, "Content-Type": "text/plain; charset=utf-8" } });
    }
    return new Response(html, { headers });
  }
  const links = examples.map(([key, example]) =>
    `<li><a href="?template=${key}">${escapeHtml(example.subject)}</a> <a aria-label="Plain text for ${escapeHtml(example.subject)}" href="?template=${key}&amp;format=text">Plain text</a></li>`).join("");
  return new Response(`<!doctype html><html lang="en"><head><title>Email previews</title><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{max-width:48rem;margin:auto;padding:1rem;font:1rem/1.5 system-ui}a{display:inline-flex;align-items:center;min-height:44px;margin-right:1rem}</style></head><body><h1>Email previews</h1><ul>${links}</ul></body></html>`, { headers });
}
