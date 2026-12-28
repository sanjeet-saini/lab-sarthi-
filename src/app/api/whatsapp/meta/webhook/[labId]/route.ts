import { createHmac, timingSafeEqual } from "node:crypto";
import { sql } from "drizzle-orm";
import { withLab } from "@/server/db/tenant";

import { waAccount } from "@/server/whatsapp/reports";
import { unseal } from "../../../../../../../scripts/whatsapp/crypto.mjs";
import { metaFailure } from "../../../../../../../scripts/whatsapp/meta.mjs";
type Ctx = { params: Promise<{ labId: string }> };
async function config(id: string) {
  if (!/^[a-f0-9-]{36}$/i.test(id)) return null;
  const a = await withLab(id, (tx) => waAccount(tx, id));
  return a?.meta ? JSON.parse(unseal(id + ":meta", a.meta)) : null;
}
function same(a: string, b: string) {
  const x = Buffer.from(a),
    y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
export async function GET(req: Request, ctx: Ctx) {
  const c = await config((await ctx.params).labId),
    p = new URL(req.url).searchParams;
  return c &&
    p.get("hub.mode") === "subscribe" &&
    same(c.verify, p.get("hub.verify_token") || "")
    ? new Response(p.get("hub.challenge"))
    : new Response(null, { status: 403 });
}
export async function POST(req: Request, ctx: Ctx) {
  const { labId } = await ctx.params,
    c = await config(labId);
  if (!c) return new Response(null, { status: 403 });
  const bytes = Buffer.from(await req.arrayBuffer());
  if (
    !same(
      "sha256=" + createHmac("sha256", c.secret).update(bytes).digest("hex"),
      req.headers.get("x-hub-signature-256") || "",
    )
  )
    return new Response(null, { status: 403 });
  const updates = JSON.parse(bytes.toString());
  await withLab(labId, async (tx) => {
    for (const entry of updates.entry ?? []) {
      if (entry.id !== c.waba) continue;
      for (const { value } of entry.changes ?? []) {
        if (value?.metadata?.phone_number_id !== c.number) continue;
        for (const s of value.statuses ?? []) {
          if (
            !["delivered", "read", "failed"].includes(s.status) ||
            typeof s.id !== "string"
          )
            continue;
          await tx.execute(
            sql`select wa_observe_receipt(${labId},'meta',${s.id},${s.status},${s.status === "failed" ? metaFailure(s.errors?.[0]?.code) : null})`,
          );
        }
      }
    }
  });
  return new Response("OK");
}
