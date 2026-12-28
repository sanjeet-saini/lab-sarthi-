import type { MetadataRoute } from "next";
import { marketingConfig } from "@/lib/marketing-config";
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [
        "/api/",
        "/admin",
        "/login",
        "/signup",
        "/settings",
        "/r/",
        "/marketing",
        "/patients",
        "/reports",
        "/billing",
        "/workflow",
        "/samples",
        "/tests",
        "/doctors",
        "/profile",
        "/invite/",
        "/auth/",
      ],
    },
    sitemap: marketingConfig.origin + "/sitemap.xml",
  };
}
