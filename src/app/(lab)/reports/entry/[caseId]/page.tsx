import { pageAccess, requirePagePermission } from "@/server/auth/page-access";

import { getEntryData } from "@/server/results/entry";
import { ResultEntry, type EntryData } from "@/components/result-entry";
import { jsonSafe } from "@/lib/serialize";
export const dynamic = "force-dynamic";
export default async function Entry({
  params,
}: {
  params: Promise<{ caseId: string }>;
}) {
  const ctx = await requirePagePermission("test-results.enter");
  return (
    <ResultEntry
      data={
        jsonSafe(
          await pageAccess(getEntryData(ctx.lab.id, (await params).caseId, ctx.user.id)),
        ) as EntryData
      }
      user={{ name: ctx.user.name, labRole: ctx.user.labRole ?? "" }}
      lab={ctx.lab}
    />
  );
}
