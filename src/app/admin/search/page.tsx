import { requirePlatform } from "@/server/auth/session";
import { findAccounts } from "@/server/platform/labs";
import { AppShell } from "@/components/app-shell";
import { AppLink } from "@/components/app-link";
export default async function Search({
  searchParams,
}: {
  searchParams: Promise<{ q?: string }>;
}) {
  const ctx = await requirePlatform(),
    q = (await searchParams).q?.trim().toLowerCase() ?? "";
  const rows = await findAccounts(ctx.user.id, q);
  return (
    <AppShell
      admin
      role={ctx.user.platformRole!}
      name={ctx.user.name}
      title="Account search"
      section="/admin/search"
    >
      <div className="panel">
        {rows.length
          ? rows.map((r) => (
              <p key={r.code}>
                <AppLink
                  className="button"
                  href={"/admin/" + r.page + "?q=" + encodeURIComponent(r.code)}
                >
                  {r.name} · {r.code}
                </AppLink>
              </p>
            ))
          : "No matching accounts"}
      </div>
    </AppShell>
  );
}
