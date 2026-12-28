import { pageAccess, requirePagePermission } from "@/server/auth/page-access";
import { statement } from "@/server/wallet/statement";
import { getMonthlyPricing } from "@/server/wallet/pricing";
import { and, eq } from "drizzle-orm";
import { redirect } from "next/navigation";
import { LabWallet } from "@/components/lab-wallet";
import { getSession } from "@/server/auth/session";
import { withLab } from "@/server/db/tenant";
import { wallets } from "@/server/db/schema";
import { PublicError } from "@/server/http-error";

export const dynamic = "force-dynamic";

export default async function WalletPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.user.mustChangePassword) redirect("/profile");
  const context = await requirePagePermission("wallet.view");
  const data = await withLab(context.lab.id, async (tx) => {
    const [wallet] = await tx
      .select()
      .from(wallets)
      .where(
        and(eq(wallets.ownerType, "lab"), eq(wallets.ownerId, context.lab.id)),
      )
      .limit(1);
    if (!wallet)
      throw new PublicError(
        "Your wallet is unavailable. Please contact support.",
      );
    return {
      walletId: wallet.id,
      code: context.lab.customerCode,
      plan:
        context.lab.resellerId && context.lab.pricingPlan !== "custom"
          ? "reseller"
          : context.lab.pricingPlan,
      status: context.lab.status,
      balancePaise: wallet.balancePaise.toString(),
      trialCreditRemainingPaise: wallet.trialCreditRemainingPaise.toString(),
      trialEndsAt: context.lab.trialEndsAt?.toISOString() ?? null,
      lowBalancePaise: context.lab.lowBalancePaise.toString(),
      pricing: await getMonthlyPricing(tx, context.lab.id),
    };
  });
  const { rows } = await pageAccess(statement(context.user.id, data.walletId));
  const ledger = rows.map((e) => ({
    ...e,
    amountPaise: String(e.amountPaise),
    gstPaise: String(e.gstPaise),
    createdAt: e.createdAt.toISOString(),
  }));
  return (
    <LabWallet
      user={{ name: context.user.name, role: context.user.labRole || "Staff" }}
      labName={context.lab.name}
      data={{ ...data, ledger }}
    />
  );
}
