import { pageAccess } from "@/server/auth/page-access";
import { notFound, redirect, forbidden } from "next/navigation";
import { getSession } from "@/server/auth/session";
import { getSettingsData } from "@/server/settings";
import { SettingsWorkspace } from "@/components/settings-workspace";
import { jsonSafe } from "@/lib/serialize";
export const dynamic = "force-dynamic";
export default async function SettingsPage({
  params,
}: {
  params: Promise<{ section?: string[] }>;
}) {
  const ctx = await getSession();
  if (!ctx) redirect("/login");
  if (ctx.user.mustChangePassword) redirect("/profile");
  if (!ctx.lab) forbidden();
  const requested = (await params).section?.join("/") ?? "lab";
  if (requested === "tests") redirect("/tests");
  const section =
    requested === "signatories"
      ? "print"
      : requested === "company-sso"
        ? "lab"
        : requested;
  if (
    ![
      "lab",
      "branding","import",
      "print",
      "signatories",
      "staff",
      "roles",
      "activity",
      "company-sso",
    ].includes(section)
  )
    notFound();
  const data = await pageAccess(getSettingsData(ctx.lab.id, ctx.user.id, section));
  return (
    <SettingsWorkspace
      data={jsonSafe(data) as Parameters<typeof SettingsWorkspace>[0]["data"]}
      user={{ name: ctx.user.name, role: ctx.user.labRole ?? "owner" }}
      section={section}
    />
  );
}
