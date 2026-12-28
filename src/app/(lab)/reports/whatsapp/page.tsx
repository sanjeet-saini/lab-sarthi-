import { requirePagePermission } from "@/server/auth/page-access";

import { AppShell } from "@/components/app-shell";
import { WaLog } from "@/components/wa-reports";
export default async function Page() {
  const { lab, user } = await requirePagePermission("reports.send");
  return (
    <AppShell
      name={user.name}
      role={user.labRole ?? "owner"}
      labName={lab.name}
      section="/reports"
      title="Report delivery"
    >
      <WaLog />
    </AppShell>
  );
}
