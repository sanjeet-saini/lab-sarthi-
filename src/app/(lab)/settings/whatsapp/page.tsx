import { requirePagePermission } from "@/server/auth/page-access";

import { AppShell } from "@/components/app-shell";
import { WaSettingsPanel } from "@/components/wa-settings";
export default async function Page() {
  const { lab, user } = await requirePagePermission("settings.manage");
  return (
    <AppShell
      name={user.name}
      role={user.labRole ?? "owner"}
      labName={lab.name}
      section="/settings/lab"
      title="WhatsApp"
    >
      <WaSettingsPanel />
    </AppShell>
  );
}
