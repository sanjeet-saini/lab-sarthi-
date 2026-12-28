import {
  hasPlatformPermission,
  sectionPermission,
} from "@/lib/platform-permissions";
import { redirect, notFound, forbidden } from "next/navigation";
import { getSession } from "@/server/auth/session";
import { listPlatformData } from "@/server/platform/labs";
import { AdminWorkspace, type AdminData } from "@/components/admin-workspace";
import { jsonSafe } from "@/lib/serialize";
import { PublicError } from "@/server/http-error";
export const dynamic = "force-dynamic";
export default async function Administration({
  params,
  searchParams,
}: {
  searchParams: Promise<{ q?: string; reseller?: string | string[] }>;
  params: Promise<{ slug?: string[] }>;
}) {
  const ctx = await getSession();
  if (!ctx) redirect("/login");
  if (ctx.user.mustChangePassword) redirect("/profile");
  if (!ctx.user.platformRole) redirect("/");
  const section = (await params).slug?.join("/") ?? "overview";
  if (
    ![
      "overview",
      "roles",
      "audit",
      "labs",
      "resellers",
      "reseller-pricing",
      "users",
      "wallets",
      "settings",
      "delete-requests",
    ].includes(section)
  )
    notFound();
  if (
    sectionPermission[section] &&
    !hasPlatformPermission(ctx.user, sectionPermission[section])
  )
    forbidden();
  const reseller =
    section === "labs" ? (await searchParams).reseller : undefined;
  if (Array.isArray(reseller)) notFound();
  const data = await listPlatformData(ctx.user.id, section, reseller).catch(
    (error) => {
      if (error instanceof PublicError && error.status === 404) notFound();
      throw error;
    },
  );
  if (
    reseller &&
    reseller !== "direct" &&
    !data.resellers.some((r) => r.id === reseller)
  )
    notFound();
  return (
    <AdminWorkspace
      section={section}
      initialQuery={(await searchParams).q}
      resellerFilter={reseller}
      data={jsonSafe(data) as AdminData}
      user={{
        name: ctx.user.name,
        platformRole: ctx.user.platformRole,
        platformGrants: ctx.user.platformGrants,
      }}
    />
  );
}