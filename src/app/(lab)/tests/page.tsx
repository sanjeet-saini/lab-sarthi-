import { pageAccess, requirePagePermission } from "@/server/auth/page-access";

import { getCatalog } from "@/server/catalog/service";
import {
  CatalogWorkspace,
  type CatalogData,
} from "@/components/catalog-workspace";
import { jsonSafe } from "@/lib/serialize";
export const dynamic = "force-dynamic";
export default async function Tests() {
  const ctx = await requirePagePermission("tests.manage");
  return (
    <CatalogWorkspace
      data={jsonSafe(await pageAccess(getCatalog(ctx.lab.id, ctx.user.id))) as CatalogData}
      user={{ name: ctx.user.name, labRole: ctx.user.labRole ?? "owner" }}
      lab={ctx.lab}
    />
  );
}
