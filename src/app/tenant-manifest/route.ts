import { tenantBrand } from "@/lib/tenant-brand";

export function GET() {
  if (!tenantBrand.name) return new Response(null, { status: 404 });
  return Response.json({
    id: "/", start_url: "/", scope: "/", display: "standalone",
    name: tenantBrand.name, short_name: tenantBrand.name,
    icons: tenantBrand.logo ? [{ src: tenantBrand.logo, sizes: "any" }] : [],
  }, { headers: { "Content-Type": "application/manifest+json" } });
}
