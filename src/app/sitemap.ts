import type { MetadataRoute } from "next";
import { publicPaths } from "@/lib/marketing-content";
import { reportSamples } from "@/lib/report-samples";
import { marketingConfig } from "@/lib/marketing-config";
export default function sitemap(): MetadataRoute.Sitemap {
  return [
    ...publicPaths,
    ...reportSamples.map((s) => "/report-formats/" + s.slug + "-report-format"),
  ].map((path) => ({ url: marketingConfig.origin + path }));
}
