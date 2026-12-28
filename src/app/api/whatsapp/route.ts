import { NextRequest } from "next/server";
import { and, eq } from "drizzle-orm";
import QRCode from "qrcode";
import { z } from "zod";
import { randomBytes } from "node:crypto";
import { getSession, requireLabPermission } from "@/server/auth/session";
import { withLab } from "@/server/db/tenant";
import { waAccounts, waJobs } from "@/server/db/schema";
import { assertSameOrigin, fail } from "@/server/http";
import { PublicError } from "@/server/http-error";
import { preview, enqueue, waLog, waAccount } from "@/server/whatsapp/reports";
import { seal, unseal } from "../../../../scripts/whatsapp/crypto.mjs";
import { verifyMeta } from "../../../../scripts/whatsapp/meta.mjs";
import { normalizeIndianMobile } from "@/lib/phone";
const options = z.object({
  provider: z.enum(["qr", "meta"]),
  language: z.enum(["en", "hi"]),
  english: z.string().min(1).max(2000).includes("{link}"),
  hindi: z.string().min(1).max(2000).includes("{link}"),
  daily: z.number().int().min(1).max(28800),
  autoPatient: z.boolean(),
  autoDoctor: z.boolean(),
  template: z.string().max(600),
});
const id = z.string().uuid();
function uuid(value: unknown) {
  if (!id.safeParse(value).success)
    throw new PublicError("Choose a valid record.");
  return value as string;
}
const privateResponse={headers:{"Cache-Control":"private, no-store"}};
export async function GET(req: NextRequest) {
  try {
    const view = req.nextUrl.searchParams.get("view") || "settings";
    if (!["settings", "log", "preview", "status"].includes(view))
      throw new PublicError("Unknown view.", 404);
    if (view === "status") {
      const ctx = await getSession();
      if (!ctx?.lab || ctx.user.mustChangePassword)
        throw new PublicError("Sign in to your laboratory.", 403);
      const labId = ctx.lab.id;
      return Response.json(
        await withLab(labId, async (tx) => ({
          status: (await waAccount(tx, labId))?.status || "disconnected",
        })),privateResponse,
      );
    }
    const { lab } = await requireLabPermission(
      view === "settings" ? "settings.manage" : "reports.send",
    );
    return Response.json(
      await withLab(lab.id, async (tx) => {
        if (view === "preview")
          return preview(
            tx,
            lab.id,
            uuid(req.nextUrl.searchParams.get("case")),
          );
        if (view === "log")
          return waLog(
            tx,
            lab.id,
            req.nextUrl.searchParams.has("case")
              ? uuid(req.nextUrl.searchParams.get("case"))
              : undefined,
          );
        const a = await waAccount(tx, lab.id);

        const meta = a?.meta
          ? JSON.parse(unseal(lab.id + ":meta", a.meta))
          : null;
        return {
          labId: lab.id,
          metaNumber: meta?.number,
          metaWaba: meta?.waba,
          status: a?.status || "disconnected",
          notice: a?.notice || false,
          linkedNumber: a?.linkedNumber,
          linkedName: a?.linkedName,
          templates: a?.templates || [],
          settings: a?.settings || {},
          metaHint: a?.metaHint,
          qr:
            a?.qr && a.wanted
              ? await QRCode.toDataURL(unseal(lab.id + ":qr", a.qr))
              : null,
        };
      }),privateResponse,
    );
  } catch (e) {
    return fail(e);
  }
}
export async function POST(req: NextRequest) {
  try {
    assertSameOrigin(req);
    const b = await req.json(),
      send = ["send", "bulk", "retry"].includes(b.action);
    const { lab, user } = await requireLabPermission(
      send ? "reports.send" : "settings.manage",
    );
    if (b.action === "meta") {
      const previous = await withLab(lab.id, async (tx) => {
        const a = await waAccount(tx, lab.id);
        return a?.meta ? JSON.parse(unseal(lab.id + ":meta", a.meta)) : null;
      });
      const parsed = z
        .object({
          number: z.string().regex(/^\d{5,30}$/),
          waba: z.string().regex(/^\d{5,30}$/),
          token: z.string().min(8).max(4096),
          secret: z.string().min(8).max(512),
        })
        .safeParse({
          ...b,
          token: b.token || previous?.token,
          secret: b.secret || previous?.secret,
        });
      if (!parsed.success)
        throw new PublicError(
          "Enter the number ID, business account ID, access token and app secret.",
        );
      const cfg = parsed.data;
      let templates;
      try {
        templates = await verifyMeta(cfg);
      } catch (e) {
        throw new PublicError(
          e instanceof Error &&
          /^(This phone|Reconnect|Meta could|Select an approved)/.test(
            e.message,
          )
            ? e.message
            : "Could not verify this Meta account. Check the IDs and credentials.",
        );
      }
      const verify = previous?.verify || randomBytes(24).toString("base64url"),
        data = {
          meta: seal(lab.id + ":meta", JSON.stringify({ ...cfg, verify })),
          templates,
          metaHint:
            "Token ••••" +
            cfg.token.slice(-4) +
            " · App secret ••••" +
            cfg.secret.slice(-4),
        };
      await withLab(lab.id, (tx) =>
        tx
          .insert(waAccounts)
          .values({ labId: lab.id, ...data })
          .onConflictDoUpdate({ target: waAccounts.labId, set: data }),
      );
      return Response.json({ verify: previous ? undefined : verify },privateResponse);
    }
    const result = await withLab(lab.id, async (tx) => {
      if (b.action === "send" || b.action === "bulk") {
        const ids = z.array(id).min(1).max(100).safeParse(b.cases),
          roles = z
            .array(z.enum(["patient", "doctor"]))
            .min(1)
            .max(2)
            .safeParse(b.roles);
        if (
          !ids.success ||
          !roles.success ||
          (b.action === "send" && ids.data.length !== 1) ||
          (b.message !== undefined && typeof b.message !== "string")
        )
          throw new PublicError("Select cases and recipients.");
        for (const c of new Set(ids.data))
          await enqueue(
            tx,
            lab.id,
            c,
            roles.data,
            b.message,
            b.action === "bulk",
          );
        return;
      }
      if (b.action === "retry") {
        const [job] = await tx
          .select()
          .from(waJobs)
          .where(
            and(
              eq(waJobs.id, uuid(b.id)),
              eq(waJobs.labId, lab.id),
              eq(waJobs.status, "failed"),
            ),
          )
          .for("update");
        if (!job?.reportId)
          throw new PublicError("Choose a failed report delivery.");
        const p = await preview(tx, lab.id, uuid(b.caseId)),
          person = p.people.find((x) => x.role === job.recipient);
        if (p.reportId !== job.reportId || !person?.phone || !p.connected)
          throw new PublicError(
            "Check the recipient and connect a sender before retrying.",
          );
        await tx
          .update(waJobs)
          .set({
            phone: person.phone,
            body: p.message,
            status: "pending",
            error: null,
            messageId: null,
            fallbackProvider: null,
            updatedAt: new Date(),
          })
          .where(eq(waJobs.id, job.id));
        return;
      }
      await tx
        .insert(waAccounts)
        .values({ labId: lab.id })
        .onConflictDoNothing();
      const a = await waAccount(tx, lab.id);
      if (b.action === "test") {
        const phone = normalizeIndianMobile(user.phone ?? "");
        if (!phone || a.status !== "connected")
          throw new PublicError(
            "Connect WhatsApp Web and add a valid mobile to your profile first.",
          );
        await tx.insert(waJobs).values({
          labId: lab.id,
          recipient: "self",
          phone,
          body: "Your Lab Sarthi WhatsApp connection is working.",
        });
        return;
      }
      if (b.action === "settings") {
        const parsed = options.safeParse(b.settings);
        if (!parsed.success)
          throw new PublicError(
            "Keep {link} in both templates and use a daily limit from 1 to 28,800.",
          );
        if (
          parsed.data.template &&
          !a.templates.some(
            (t) =>
              t.compatible &&
              t.name + "/" + t.language === parsed.data.template,
          )
        )
          throw new PublicError("Choose an approved template.");
        await tx
          .update(waAccounts)
          .set({ settings: parsed.data })
          .where(eq(waAccounts.labId, lab.id));
        return;
      }
      if (b.action === "connect") {
        if (!a.notice && b.accept !== true)
          throw new PublicError("Read and accept the connection notice.");
        seal(lab.id, "check");
        await tx
          .update(waAccounts)
          .set({
            wanted: true,
            notice: true,
            status: a.wanted ? a.status : "connecting",
          })
          .where(eq(waAccounts.labId, lab.id));
        return;
      }
      if (b.action === "disconnect") {
        await tx
          .update(waAccounts)
          .set({ wanted: false, status: "disconnecting", qr: null })
          .where(eq(waAccounts.labId, lab.id));
        return;
      }
      throw new PublicError("Unknown action.");
    });
    return Response.json(result ?? { ok: true });
  } catch (e) {
    return fail(e);
  }
}
