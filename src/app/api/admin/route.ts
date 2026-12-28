import {
  changePlatformUser,
  changeRole,
  mayManage,
} from "@/server/platform/people";
import { extendTrial } from "@/server/trials";
import { savePricing, saveResellerPricing } from "@/server/platform/pricing";
import { NextRequest, NextResponse } from "next/server";
import {
  requirePlatform,
  startImpersonation,
  returnToAdmin,
} from "@/server/auth/session";
import {
  createLab,
  updateLab,
  requestLabDelete,
  approveLabDelete,
  platformActor,
  approveCompanySso,
} from "@/server/platform/labs";
import {
  createReseller,
  editReseller,
  createPlatformUser,
} from "@/server/platform/resellers";
import { updatePlatformSettings } from "@/server/platform/settings";
import { and, eq, isNotNull, isNull } from "drizzle-orm";
import { auditLog, enquiries, labs, users } from "@/server/db/schema";
import {
  createInvitationInTransaction,
  sendInvitationEmail,
} from "@/server/auth/invitations";
import { manageAccount } from "@/server/platform/account-access";
import { assertSameOrigin, fail } from "@/server/http";
import { PublicError } from "@/server/http-error";
import { parsePaise } from "@/lib/money";
import { jsonSafe } from "@/lib/serialize";
import { withPlatform } from "@/server/db/tenant";
import { topUp, adjust, transferResellerToLab } from "@/server/wallet/wallet";
import { creditGst } from "@/lib/credit";
import { hasPlatformPermission } from "@/server/platform/permissions";
import { auditedRoute } from "@/server/auth/audited-route";
const amount = (v: unknown) => parsePaise(String(v ?? "0"));
export const POST = auditedRoute(handle);
async function handle(request: NextRequest) {
  try {
    assertSameOrigin(request);
    const b = await request.json();
    if (b.action === "return-admin")
      return NextResponse.json(await returnToAdmin());
    const ctx = await requirePlatform();
    if (
      ctx.impersonatedBy &&
      [
        "login-as",
        "set-password",
        "send-reset",
        "resend-invite",
        "resend-lab-invite",
        "resend-reseller-invite",
        "platform-password",
        "platform-reset",
      ].includes(b.action)
    )
      throw new PublicError("Return to admin to manage account access", 403);
    if (b.action === "login-as")
      return NextResponse.json(await startImpersonation(String(b.id)));
    let result: unknown = { ok: true };
    switch (b.action) {
      case "platform-user":
        if (ctx.impersonatedBy)
          throw new PublicError("Return to admin to manage users", 403);
        result = await changePlatformUser(
          ctx.user.id,
          String(b.id),
          String(b.operation),
          b,
        );
        break;
      case "platform-role":
        if (ctx.impersonatedBy)
          throw new PublicError("Return to admin to manage roles", 403);
        result = await changeRole(ctx.user.id, b);
        break;
      case "extend-trial":
        result = await extendTrial(ctx.user.id, String(b.id), Number(b.days));
        break;
      case "reseller-pricing":
        result = await saveResellerPricing(
          ctx.user.id,
          String(b.resellerId),
          String(b.kind),
          b.slabs,
          b.labId,
        );
        break;
      case "save-pricing":
        result = await savePricing(
          ctx.user.id,
          b.labId || null,
          b.slabs,
          b.trialCredit === undefined ? undefined : amount(b.trialCredit),
        );
        break;
      case "approve-company-sso":
        result = await approveCompanySso(
          ctx.user.id,
          String(b.id),
          String(b.domain ?? ""),
          String(b.revision ?? ""),
        );
        break;
      case "create-lab":
        result = await createLab(
          {
            name: String(b.name ?? ""),
            pricingPlan: b.pricingPlan,
            slabs: b.slabs,
            ownerEmail: String(b.ownerEmail ?? ""),
            resellerId: b.resellerId || undefined,
            invoicePrefix: b.invoicePrefix || undefined,
            ...(b.rate !== undefined
              ? { perTestRatePaise: amount(b.rate) }
              : {}),
            ...(b.trialCredit !== undefined
              ? { trialCreditPaise: amount(b.trialCredit) }
              : {}),
          },
          ctx.user.id,
        );
        break;
      case "update-lab":
        result = await updateLab(ctx.user.id, String(b.id), {
          name: b.name,
          pricingPlan: b.pricingPlan,
          slabs: b.slabs,
          city: b.city,
          address: b.address,
          phone: b.phone,
          phone2: b.phone2,
          email: b.email,
          gstin: b.gstin,
          registration: b.registration,
          status: b.status,
          resellerId:
            b.resellerId === undefined ? undefined : b.resellerId || null,
          expectedResellerId:
            b.expectedResellerId === undefined
              ? undefined
              : b.expectedResellerId || null,
          invoicePrefix: b.invoicePrefix,
          invoiceStart: b.invoiceStart ? Number(b.invoiceStart) : undefined,
          ...(b.rate !== undefined ? { perTestRatePaise: amount(b.rate) } : {}),
          ...(b.lowBalance !== undefined
            ? { lowBalancePaise: amount(b.lowBalance) }
            : {}),
        });
        break;
      case "request-delete":
        result = await requestLabDelete(
          ctx.user.id,
          String(b.id),
          String(b.reason ?? ""),
        );
        break;
      case "approve-delete":
        if (b.confirmation !== "SUSPEND")
          throw new PublicError("Type SUSPEND to confirm");
        result = await approveLabDelete(ctx.user.id, String(b.id));
        break;
      case "update-lead":
        result = await withPlatform(async (tx) => {
          await platformActor(tx, ctx.user.id, undefined, "leads.manage");
          if (!["new", "contacted", "closed"].includes(b.status))
            throw new PublicError("Choose a lead status");
          const [lead] = await tx
            .select({ status: enquiries.status })
            .from(enquiries)
            .where(eq(enquiries.id, String(b.id)))
            .for("update");
          if (!lead) throw new PublicError("Lead not found", 404);
          await tx
            .update(enquiries)
            .set({ status: b.status })
            .where(eq(enquiries.id, String(b.id)));
          await tx.insert(auditLog).values({
            userId: ctx.user.id,
            action: "lead.status",
            entityId: String(b.id),
            details: { before: lead, after: { status: b.status } },
          });
          return { ok: true };
        });
        break;
      case "edit-reseller":
        result = await editReseller(ctx.user.id, String(b.id), b);
        break;
      case "create-reseller":
        result = await createReseller(ctx.user.id, {
          name: String(b.name ?? ""),
          email: String(b.email ?? ""),
          phone: b.phone || undefined,
          ...(b.cost !== undefined ? { costPaise: amount(b.cost) } : {}),
          ...(b.sellingRate !== undefined
            ? { defaultRatePaise: amount(b.sellingRate) }
            : {}),
        });
        break;
      case "create-user":
        result = await createPlatformUser(ctx.user.id, {
          name: b.name,
          email: b.email,
          phone: b.phone,
          platformRole: b.platformRole,
          resellerId: b.resellerId || undefined,
        });
        break;
      case "save-settings":
        result = await updatePlatformSettings(ctx.user.id, {
          ...(b.rate !== undefined ? { defaultRatePaise: amount(b.rate) } : {}),
          ...(b.trialCredit !== undefined
            ? { trialCreditPaise: amount(b.trialCredit) }
            : {}),
          ...(b.resellerNegative !== undefined
            ? { resellerNegative: String(b.resellerNegative) === "true" }
            : {}),
          ...(b.adminCredit !== undefined
            ? { adminCredit: b.adminCredit === "true" }
            : {}),
          ...(b.adminImpersonate !== undefined
            ? { adminImpersonate: b.adminImpersonate === "true" }
            : {}),
        });
        break;
      case "save-smtp":
        result = await updatePlatformSettings(ctx.user.id, {
          smtp: {
            host: String(b.host ?? ""),
            port: Number(b.port),
            secure: b.secure === "true",
            user: b.user,
            password: b.password,
            from: String(b.from ?? ""),
          },
        });
        break;
      case "save-sso":
        result = await updatePlatformSettings(ctx.user.id, {
          sso: {
            [String(b.provider)]: {
              issuer: String(b.issuer ?? ""),
              clientId: String(b.clientId ?? ""),
              clientSecret: String(b.clientSecret ?? ""),
              domains: String(b.domains ?? "").split(/[\s,;]+/),
            },
          },
        });
        break;
      case "save-captcha":
        result = await updatePlatformSettings(ctx.user.id, {
          captcha: {
            siteKey: String(b.siteKey ?? ""),
            secretKey: String(b.secretKey ?? ""),
            minScore: Number(b.minScore || 0.3),
            token: String(b.captchaToken ?? ""),
          },
        });
        break;
      case "remove-sign-in":
        result = await updatePlatformSettings(ctx.user.id, {
          removeSignIn: String(b.method ?? ""),
        });
        break;
      case "save-gst":
        result = await updatePlatformSettings(ctx.user.id, {
          gstDetails: {
            name: String(b.name ?? ""),
            gstin: String(b.gstin ?? ""),
            state: String(b.state ?? ""),
            address: String(b.address ?? ""),
          },
        });
        break;
      case "platform-password":
      case "platform-reset":
        result = await manageAccount(
          ctx.user.id,
          String(b.id),
          b.action === "platform-password" ? "set-password" : "send-reset",
          b,
          true,
        );
        break;
      case "set-password":
      case "send-reset":
        result = await manageAccount(ctx.user.id, String(b.id), b.action, b);
        break;
      case "resend-reseller-invite":
        result = await manageAccount(
          ctx.user.id,
          String(b.id),
          "resend-invite",
        );
        break;
      case "resend-invite":
      case "resend-lab-invite": {
        const labInvite = b.action === "resend-lab-invite";
        if (labInvite && !b.labId && !b.id)
          throw new PublicError("Select a lab or user");
        const invite = await withPlatform(async (tx) => {
          const actor = await platformActor(
            tx,
            ctx.user.id,
            undefined,
            labInvite ? "labs.edit" : "platform-users.manage",
          );
          const query = tx
            .select({ id: users.id, email: users.email, labId: users.labId })
            .from(users);
          const [target] = labInvite
            ? await query
                .innerJoin(labs, eq(labs.id, users.labId))
                .where(
                  and(
                    isNull(users.platformRole),
                    eq(users.active, true),
                    b.labId ? eq(labs.id, String(b.labId)) : undefined,
                    b.id
                      ? eq(users.id, String(b.id))
                      : eq(users.labRole, "owner"),
                    actor.platformRole === "reseller"
                      ? eq(labs.resellerId, actor.resellerId!)
                      : undefined,
                  ),
                )
                .orderBy(users.createdAt, users.id)
                .limit(1)
                .for("update")
            : await query
                .where(
                  and(
                    eq(users.id, String(b.id)),
                    isNotNull(users.platformRole),
                    eq(users.active, true),
                  ),
                )
                .for("update");
          if (!target) throw new PublicError("User not found", 404);
          if (!labInvite && actor.platformRole !== "super_admin") {
            const [user] = await tx
              .select()
              .from(users)
              .where(eq(users.id, target.id));
            if (!mayManage(actor, user))
              throw new PublicError("Permission denied", 403);
          }
          const token = await createInvitationInTransaction(tx, target.id);
          await tx.insert(auditLog).values({
            userId: actor.id,
            labId: target.labId,
            action: "account.resend-invite",
            entityId: target.id,
          });
          return { email: target.email, token };
        });
        try {
          await sendInvitationEmail(invite.email, invite.token);
        } catch {
          result = { ok: true, inviteDelivery: "pending" };
        }
        break;
      }
      case "top-up":
        result = await withPlatform(async (tx) => {
          if (!["lab", "reseller"].includes(b.ownerType))
            throw new PublicError("Invalid wallet owner");
          const credit = amount(b.amount);
          return topUp(tx, b.ownerType, String(b.ownerId), credit, {
            userId: ctx.user.id,
            gstPaise: creditGst(credit, b.mode),
            mode: b.mode,
            requestId: b.requestId,
            reference: b.reference,
            reason: String(b.reason ?? ""),
          });
        });
        break;
      case "adjust":
        result = await withPlatform(async (tx) => {
          if (
            !hasPlatformPermission(
              await platformActor(tx, ctx.user.id),
              "wallets.adjust",
            )
          )
            throw new PublicError("Adjustment permission required", 403);
          if (
            !["lab", "reseller"].includes(b.ownerType) ||
            !["credit", "debit"].includes(b.direction)
          )
            throw new PublicError("Invalid adjustment");
          return adjust(
            tx,
            b.ownerType,
            String(b.ownerId),
            amount(b.amount) * (b.direction === "debit" ? -1n : 1n),
            ctx.user.id,
            String(b.reason ?? ""),
            b.requestId,
          );
        });
        break;
      case "transfer":
        result = await withPlatform((tx) =>
          transferResellerToLab(
            tx,
            String(b.resellerId),
            String(b.labId),
            amount(b.amount),
            ctx.user.id,
            b.requestId,
          ),
        );
        break;
      default:
        throw new PublicError("Invalid administration action");
    }
    return NextResponse.json(jsonSafe(result ?? { ok: true }));
  } catch (e) {
    return fail(e);
  }
}
