import { notFound } from "next/navigation";
import { ContentPage, getContentMeta } from "@/components/marketing-content";
import { publicPaths } from "@/lib/marketing-content";
import { reportSamples } from "@/lib/report-samples";
import { marketingMetadata } from "@/lib/marketing-metadata";
export const dynamicParams = false;
export function generateStaticParams() {
  return [
    ...publicPaths.filter((p) => p !== "/" && p !== "/pricing"),
    ...reportSamples.map((s) => "/report-formats/" + s.slug + "-report-format"),
  ].map((path) => ({ page: path.slice(1).split("/") }));
}
export async function generateMetadata({
  params,
}: {
  params: Promise<{ page: string[] }>;
}) {
  const path = "/" + (await params).page.join("/");
  const meta = getContentMeta(path);
  return meta ? marketingMetadata(path, meta.title, meta.description) : {};
}
export default async function PublicContentPage({
  params,
}: {
  params: Promise<{ page: string[] }>;
}) {
  const path = "/" + (await params).page.join("/");
  if (!getContentMeta(path)) notFound();
  return <ContentPage path={path} />;
}
