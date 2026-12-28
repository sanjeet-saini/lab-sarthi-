import {mayManage} from "./people";
import {hasPlatformPermission} from "@/lib/platform-permissions";
import { emails } from "@/server/email/templates";
import { eq } from "drizzle-orm";
import {
  auditLog,
  users,
  sessions,
  loginCodes,
  invitations,
} from "../db/schema";
import { withPlatform } from "../db/tenant";
import { platformActor } from "./labs";
import { AuthError } from "../auth/permissions";
import { PublicError } from "../http-error";
import { hashPassword } from "../auth/password";
import {
  createInvitationInTransaction,
  sendInvitationEmail,
} from "../auth/invitations";
import { sendMail, recipientCode } from "../auth/mailer";

export async function manageAccount(
  actorId: string,
  targetId: string,
  action: "set-password" | "send-reset" | "resend-invite",
  input: { password?: string; confirm?: string; change?: string } = {},
  platformOnly=false,
) {
  const result = await withPlatform(async (tx) => {
    const actor = await platformActor(tx, actorId);
    const [target] = await tx
      .select()
      .from(users)
      .where(eq(users.id, targetId))
      .for("update");
    if(platformOnly && !target?.platformRole) throw new PublicError("Platform user not found",404);
    if(platformOnly ? !hasPlatformPermission(actor,"platform-users.manage") || !mayManage(actor,target) :
      actor.platformRole==="reseller" || !hasPlatformPermission(actor,target?.labId?"labs.edit":"resellers.edit")) throw new AuthError();
    if (action === "resend-invite" && target?.platformRole !== "reseller")
      throw new PublicError("User not found", 404);
    if (
      !target?.active ||
      (!platformOnly && !(target.labId && target.labRole && !target.platformRole) &&
        !(
          !target.labId &&
          target.platformRole === "reseller" &&
          target.resellerId
        ))
    )
      throw new AuthError();
    let token;
    if (action === "set-password") {
      if (!input.password || input.password !== input.confirm)
        throw new PublicError("The two passwords must match");
      const hash = await hashPassword(input.password);
      await tx
        .update(users)
        .set({
          passwordHash: hash,
          mustChangePassword: input.change !== "false",
        })
        .where(eq(users.id, target.id));
      await tx.delete(sessions).where(eq(sessions.userId, target.id));
      await tx
        .update(loginCodes)
        .set({ consumed: true })
        .where(eq(loginCodes.userId, target.id));
      await tx
        .update(invitations)
        .set({ consumed: true })
        .where(eq(invitations.userId, target.id));
    } else
      token = await createInvitationInTransaction(
        tx,
        target.id,
        action === "send-reset" ? "reset" : "invite",
      );
    await tx.insert(auditLog).values({
      labId: target.labId,
      userId: actor.id,
      action: "account." + action,
      entityId: target.id,
    });
    return {
      email: target.email,
      token,
      code: await recipientCode(tx, target.email),
    };
  });
  try {
    if (action === "send-reset")
      await sendMail(
        {
          to: result.email,
          content: emails.reset(result.token!),
        },
        undefined,
        result.code,
      );
    else if (result.token)
      await sendInvitationEmail(result.email, result.token);
    else
      await sendMail(
        {
          to: result.email,
          content: emails.passwordChanged(),
        },
        undefined,
        result.code,
      );
    return { ok: true };
  } catch {
    return { ok: true, inviteDelivery: "pending" };
  }
}
