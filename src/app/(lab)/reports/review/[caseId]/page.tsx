import { pageAccess, requirePagePermission } from "@/server/auth/page-access";

import { getEntryData } from "@/server/results/entry";
import { ResultEntry, type EntryData } from "@/components/result-entry";
import { jsonSafe } from "@/lib/serialize";
export const dynamic = "force-dynamic";
export default async function Review({
  params,
}: {
  params: Promise<{ caseId: string }>;
}) {
  const ctx = await requirePagePermission("reviews.approve");
  return (
    <ResultEntry
      review
      data={
        jsonSafe(
          await pageAccess(getEntryData(
            ctx.lab.id,
            (await params).caseId,
            ctx.user.id,
            "review",
          )),
        ) as EntryData
      }
      user={{ name: ctx.user.name, labRole: ctx.user.labRole ?? "" }}
      lab={ctx.lab}
    />
  );
}
