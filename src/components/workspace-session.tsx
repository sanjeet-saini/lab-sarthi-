import { cookies } from "next/headers";
import { getSession } from "@/server/auth/session";
import { ReturnToAdmin } from "./return-to-admin";
export async function WorkspaceSession({
  children,
}: {
  children: React.ReactNode;
}) {
  if (!(await cookies()).has("lab_sarthi_admin_return")) return children;
  const ctx = await getSession();
  return (
    <div className="acting-workspace">
      <ReturnToAdmin
        label={
          ctx?.impersonatedBy
            ? `You are signed in as ${ctx.user.name} (${ctx.workspaceName} · ${ctx.accountCode})`
            : "Your workspace session has ended."
        }
      />
      {children}
    </div>
  );
}
