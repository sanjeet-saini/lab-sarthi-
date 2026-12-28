import { pageAccess } from "@/server/auth/page-access";
import { notFound, redirect, forbidden } from "next/navigation";
import { getSession } from "@/server/auth/session";
import { getWorkspace } from "@/server/workspace";
import { Workspace, type WorkspaceData } from "@/components/workspace";
import { jsonSafe } from "@/lib/serialize";
export const dynamic = "force-dynamic";
export default async function LabPage({
  params,searchParams,
}: {
  searchParams: Promise<Record<string,string|undefined>>;
  params: Promise<{ slug?: string[] }>;
}) {
  const ctx = await getSession();
  if (!ctx) redirect("/login");
  if (ctx.user.mustChangePassword) redirect("/profile");
  const requested = (await params).slug?.join("/") ?? "overview";
  if (!ctx.lab) {if(["overview","dashboard"].includes(requested)) redirect("/admin");forbidden();}
  const section = requested === "dashboard" ? "overview" : requested;
  if (
    ![
      "overview",
      "workflow",
      "samples",
      "reports/entry",
      "reports/review",
      "reports",
      "patients",
      "doctors",
      "billing",
    ].includes(section)
  )
    notFound();
  return (
    <Workspace
      key={section}
      data={
        jsonSafe(
          await pageAccess(getWorkspace(ctx.lab.id, ctx.user.id, section, Object.fromEntries(Object.entries(await searchParams).filter(([,v])=>typeof v==='string')))),
        ) as WorkspaceData
      }
      section={section}
      user={{ name: ctx.user.name, labRole: ctx.user.labRole ?? "" }}
      lab={ctx.lab}
      appUrl={process.env.APP_URL ?? "https://app.labsarthi.in"}
    />
  );
}
