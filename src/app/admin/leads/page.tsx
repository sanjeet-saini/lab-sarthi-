import { hasPlatformPermission } from "@/lib/platform-permissions";
import { redirect, forbidden } from "next/navigation";
import { getSession } from "@/server/auth/session";
import { listPlatformData } from "@/server/platform/labs";
import { AdminLeads } from "@/components/admin-leads";
export const dynamic = "force-dynamic";
export default async function LeadsPage() {
  const ctx = await getSession();
  if (!ctx) redirect("/login");
  if (ctx.user.mustChangePassword) redirect("/profile");
  if (!hasPlatformPermission(ctx.user, "leads.view")) forbidden();
  const data = await listPlatformData(ctx.user.id, "leads");
  return (
    <AdminLeads
      name={ctx.user.name}
      role={ctx.user.platformRole!}
      mayManage={hasPlatformPermission(ctx.user, "leads.manage")}
      leads={data.enquiries.map((lead) => ({
        ...lead,
        createdAt: lead.createdAt.toISOString(),
      }))}
    />
  );
}