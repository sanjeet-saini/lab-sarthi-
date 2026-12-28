import { hasPlatformPermission } from "@/lib/platform-permissions";
import { redirect, forbidden } from "next/navigation";
import { getSession } from "@/server/auth/session";
import { listPlatformData } from "@/server/platform/labs";
import { AdminPricing } from "@/components/admin-pricing";
export const dynamic = "force-dynamic";
export default async function PricingAdministration({
  searchParams,
}: {
  searchParams: Promise<{ lab?: string }>;
}) {
  const ctx = await getSession();
  if (!ctx) redirect("/login");
  if (ctx.user.mustChangePassword) redirect("/profile");
  if (!hasPlatformPermission(ctx.user, "pricing.view")) forbidden();
  if (ctx.user.platformRole === "reseller") redirect("/admin/reseller-pricing");
  const data = await listPlatformData(ctx.user.id, "pricing");
  const credit = data.settings?.trialCreditPaise ?? 10000n;
  const trialCredit = `${credit / 100n}.${String(credit % 100n).padStart(2, "0")}`;
  return (
    <AdminPricing
      initialLab={(await searchParams).lab}
      name={ctx.user.name}
      role={ctx.user.platformRole!}
      mayEdit={hasPlatformPermission(ctx.user, "pricing.edit")}
      defaults={data.pricingSlabs}
      overrides={data.labPricingSlabs}
      labs={data.labs.map(({ id, name }) => ({ id, name }))}
      trialCredit={trialCredit}
    />
  );
}