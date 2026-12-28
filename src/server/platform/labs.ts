import { hasPlatformPermission as can, type PlatformPermission, sectionPermission } from "@/lib/platform-permissions";
import { requiresPasswordChange } from "@/server/auth/session";
import { normalizeIndianMobile } from "@/lib/phone";
import { reportMonth, slabForReport, validateSlabs } from "@/lib/pricing";
import { hasPlatformPermission } from "./permissions";
import { getPricingSlabs } from "../wallet/pricing";
import { and, eq, inArray, isNull, isNotNull, or, desc, lte, sql } from "drizzle-orm";
import {
  auditLog,
  counters,
  deleteRequests,
  enquiries,
  notifications,
  labSettings,
  labs,
  platformSettings,
  platformRoles, resellerMonths,
  pricingSlabs,
  resellers,
  users,
  walletLedger,
  wallets,
  type User,
} from "../db/schema";
import { withPlatform, type Tx } from "../db/tenant";
import { PublicError } from "../http-error";
import { AuthError, type PlatformRole } from "../auth/permissions";
import {
  createInvitationInTransaction,
  sendInvitationEmail,
} from "../auth/invitations";
import { normalizeIdentifier } from "../auth/identity";
import { decryptSecret, tokenDigest } from "../auth/crypto";

export async function platformActor(
  tx: Tx,
  userId: string,
  roles: PlatformRole[] = ["super_admin", "admin", "reseller", "custom"],
  permission?: PlatformPermission,
): Promise<User> {
  const [actor] = await tx
    .select()
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (
    !actor?.active ||
    (await requiresPasswordChange(tx, actor)) ||
    (permission ? !can(actor,permission) : !roles.includes(actor.platformRole as PlatformRole))
  )
    throw new AuthError();
  if (actor.platformRole === "reseller") {
    if (!actor.resellerId) throw new AuthError();
    const [reseller] = await tx
      .select()
      .from(resellers)
      .where(eq(resellers.id, actor.resellerId))
      .limit(1);
    if (!reseller || reseller.status !== "active") throw new AuthError();
  }
  return actor;
}

export function validatedName(value: string): string {
  const name = value.trim();
  if (!name || name.length > 160)
    throw new PublicError("Enter a name of up to 160 characters");
  return name;
}
export function validatedEmail(value: string): string {
  const email = normalizeIdentifier(value);
  if (!email?.includes("@"))
    throw new PublicError("Enter a valid email address");
  return email;
}
export function validatedMoney(value: bigint): bigint {
  if (typeof value !== "bigint" || value < 0n)
    throw new PublicError("Enter a non-negative amount");
  return value;
}

export async function findAccounts(userId: string, query: string) {
  const term = query.trim().toLowerCase().slice(0, 160);
  if (!term) return [];
  return withPlatform(async (tx) => {
    const actor = await platformActor(tx, userId);
    if(!can(actor,"labs.view") && !can(actor,"resellers.view")) throw new AuthError();
    const scoped = actor.platformRole === "reseller";
    const customers = await tx
      .select({ name: labs.name, code: labs.customerCode })
      .from(labs)
      .where(
        and(
          scoped ? eq(labs.resellerId, actor.resellerId!) : undefined,
          sql`strpos(lower(${labs.customerCode} || ' ' || ${labs.name}),${term})>0`,
        ),
      )
      .orderBy(labs.name)
      .limit(100);
    const partners = await tx
      .select({ name: resellers.name, code: resellers.resellerCode })
      .from(resellers)
      .where(
        and(
          scoped ? eq(resellers.id, actor.resellerId!) : undefined,
          sql`strpos(lower(${resellers.resellerCode} || ' ' || ${resellers.name}),${term})>0`,
        ),
      )
      .orderBy(resellers.name)
      .limit(100);
    return [
      ...customers.filter(()=> can(actor,"labs.view")).map((row) => ({ ...row, page: "labs" })),
      ...partners.filter(()=> can(actor,"resellers.view")).map((row) => ({ ...row, page: "resellers" })),
    ];
  });
}
export async function listLabsForUser(userId: string) {
  return withPlatform(async (tx) => {
    const actor = await platformActor(tx, userId, undefined, "labs.view");
    return tx
      .select()
      .from(labs)
      .where(
        actor.platformRole === "reseller"
          ? eq(labs.resellerId, actor.resellerId!)
          : undefined,
      )
      .orderBy(desc(labs.createdAt));
  });
}

type PlanInput = { pricingPlan?: string; slabs?: unknown };
async function applyPlan(
  tx: Tx,
  labId: string,
  resellerId: string | null,
  input: PlanInput,
  actor: User,
) {
  const plan = input.pricingPlan;
  if (!plan) return;
  if(plan==="custom" && actor.platformRole==="custom" && !can(actor,"pricing.edit")) throw new AuthError();
  if (
    !["standard", "custom", "reseller"].includes(plan) ||
    (plan === "reseller" && !resellerId)
  )
    throw new PublicError("Choose an available pricing plan");
  if (plan === "custom" && actor.platformRole === "reseller")
    throw new AuthError();
  let slabs;
  try {
    slabs = plan === "custom" ? validateSlabs(input.slabs) : [];
  } catch (e) {
    throw new PublicError((e as Error).message);
  }
  if(resellerId && slabs.length) {
    const [partner]=await tx.select().from(resellers).where(eq(resellers.id,resellerId)).for("share");
    const {checkFloor}=await import("./pricing");
    checkFloor(slabs,partner.buySlabs ?? await getPricingSlabs(tx));
  }
  await tx.delete(pricingSlabs).where(eq(pricingSlabs.labId, labId));
  if (slabs.length)
    await tx.insert(pricingSlabs).values(slabs.map((s) => ({ ...s, labId })));
  await tx.update(labs).set({ pricingPlan: plan }).where(eq(labs.id, labId));
}
export type CreateLabInput = PlanInput & {
  name: string;
  ownerEmail: string;
  resellerId?: string | null;
  perTestRatePaise?: bigint;
  trialCreditPaise?: bigint;
  invoicePrefix?: string;
};
export async function createLab(input: CreateLabInput, actorUserId: string) {
  const name = validatedName(input.name);
  const ownerEmail = validatedEmail(input.ownerEmail);
  if (
    input.invoicePrefix !== undefined &&
    !/^[A-Za-z0-9-]{1,12}$/.test(input.invoicePrefix)
  )
    throw new PublicError(
      "Use 1–12 letters, digits or hyphens for the invoice prefix",
    );
  const result = await withPlatform(async (tx) => {
    const actor = await platformActor(tx, actorUserId, undefined, "labs.create");
    const [settings] = await tx
      .select()
      .from(platformSettings)
      .where(eq(platformSettings.id, 1));
    const trialCreditPaise = validatedMoney(
      input.trialCreditPaise ?? settings?.trialCreditPaise ?? 10000n,
    );
    if (
      actor.platformRole !== "super_admin" &&
      trialCreditPaise !== (settings?.trialCreditPaise ?? 10000n)
    )
      throw new AuthError("Only the platform owner can change trial credit");
    let resellerId = input.resellerId ?? null;
    if (actor.platformRole === "reseller") {
      if (resellerId && resellerId !== actor.resellerId) throw new AuthError();
      resellerId = actor.resellerId;
    }
    const [reseller] = resellerId
      ? await tx
          .select()
          .from(resellers)
          .where(eq(resellers.id, resellerId))
          .limit(1)
      : [];
    if(resellerId && trialCreditPaise !== (settings?.trialCreditPaise ?? 10000n)) throw new PublicError("Reseller labs receive the configured initial trial credit");
    if (resellerId && (!reseller || reseller.status !== "active"))
      throw new PublicError("Choose an active reseller");
    const defaultRate =
      reseller?.defaultRatePaise ?? settings?.defaultRatePaise ?? 0n;
    const perTestRatePaise = validatedMoney(
      input.perTestRatePaise ?? defaultRate,
    );
    if (actor.platformRole === "reseller" && perTestRatePaise !== defaultRate)
      throw new AuthError(
        "Only the platform owner can change the assigned rate",
      );
    const [existing] = await tx
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, ownerEmail))
      .limit(1);
    if (existing)
      throw new PublicError("This email already belongs to an account");
    const [lab] = await tx
      .insert(labs)
      .values({
        name,
        resellerId,
        perTestRatePaise,
        invoicePrefix: input.invoicePrefix?.toUpperCase() ?? "LAB",
      })
      .returning();
    await applyPlan(tx, lab.id, resellerId, input, actor);
    const [newWallet]=await tx.insert(wallets).values({
      ownerType: "lab",
      ownerId: lab.id,
      labId: lab.id,
      balancePaise: trialCreditPaise,
    }).returning();
    await tx.insert(labSettings).values({ labId: lab.id });
    const [owner] = await tx
      .insert(users)
      .values({
        labId: lab.id,
        labRole: "owner",
        name: "Lab owner",
        email: ownerEmail,
        mustChangePassword: true,
      })
      .returning();
    const token = await createInvitationInTransaction(tx, owner.id);
    if(trialCreditPaise>0n) await tx.insert(walletLedger).values({
      walletId:newWallet.id,labId:lab.id,type:"trial_credit",amountPaise:trialCreditPaise,
      reason:"Initial trial credit",ref:"trial-start:"+lab.id,userId:actor.id,
    });
    const { seedLabTests } = await import("../catalog/seed");
    await seedLabTests(tx, lab.id);
    await tx.insert(auditLog).values({
      labId: lab.id,
      userId: actor.id,
      action: "lab.created",
      entityId: lab.id,
      details: {
        trialCreditPaise: String(trialCreditPaise),
        perTestRatePaise: String(perTestRatePaise),
      },
    });
    return {
      lab: { ...lab, pricingPlan: input.pricingPlan ?? lab.pricingPlan },
      token,
    };
  });
  let inviteDelivery: "sent" | "pending" = "sent";
  try {
    await sendInvitationEmail(ownerEmail, result.token);
  } catch {
    inviteDelivery = "pending";
  }
  return { ...result.lab, inviteDelivery };
}

export async function requestLabDelete(
  userId: string,
  labId: string,
  reason: string,
) {
  const normalizedReason = reason.trim();
  if (!normalizedReason || normalizedReason.length > 1000)
    throw new PublicError("Give a reason of up to 1000 characters");
  return withPlatform(async (tx) => {
    const actor = await platformActor(tx, userId, undefined, "labs.delete-request");
    const [lab] = await tx
      .select()
      .from(labs)
      .where(eq(labs.id, labId))
      .limit(1)
      .for("update");
    if (
      !lab ||
      (actor.platformRole === "reseller" && lab.resellerId !== actor.resellerId)
    )
      throw new AuthError();
    const [existing] = await tx
      .select()
      .from(deleteRequests)
      .where(
        and(
          eq(deleteRequests.labId, labId),
          eq(deleteRequests.status, "pending"),
        ),
      )
      .limit(1);
    if (existing) return existing;
    const [request] = await tx
      .insert(deleteRequests)
      .values({ labId, requestedBy: actor.id, reason: normalizedReason })
      .returning();
    await tx.insert(auditLog).values({
      labId,
      userId: actor.id,
      action: "lab.delete_requested",
      entityId: labId,
      details: { reason: normalizedReason },
    });
    return request;
  });
}

export async function approveLabDelete(userId: string, requestId: string) {
  return withPlatform(async (tx) => {
    const actor = await platformActor(tx, userId, undefined, "labs.suspend");
    const [request] = await tx
      .select()
      .from(deleteRequests)
      .where(eq(deleteRequests.id, requestId))
      .limit(1)
      .for("update");
    if (!request) throw new PublicError("Delete request not found", 404);
    const [lab] = await tx
      .update(labs)
      .set({ status: "suspended" })
      .where(eq(labs.id, request.labId))
      .returning();
    if (request.status !== "approved") {
      await tx
        .update(deleteRequests)
        .set({ status: "approved", approvedBy: actor.id })
        .where(eq(deleteRequests.id, request.id));
      await tx.insert(auditLog).values({
        labId: request.labId,
        userId: actor.id,
        action: "lab.suspended",
        entityId: request.labId,
        details: { reason: request.reason, requestId },
      });
    }
    return lab;
  });
}

export type UpdateLabInput = PlanInput & {
  city?: string;
  address?: string;
  phone?: string;
  phone2?: string;
  email?: string;
  gstin?: string;
  registration?: string;
  expectedResellerId?: string | null;
  name?: string;
  resellerId?: string | null;
  perTestRatePaise?: bigint;
  lowBalancePaise?: bigint;
  status?: string;
  invoicePrefix?: string;
  invoiceStart?: number;
};
export async function updateLab(
  userId: string,
  labId: string,
  input: UpdateLabInput,
) {
  return withPlatform(async (tx) => {
    const statusOnly=input.status!==undefined && Object.entries(input).every(([key,value])=>key==="status" || value===undefined);
    const actor = await platformActor(tx, userId, undefined, statusOnly?undefined:"labs.edit");
    const [lab] = await tx
      .select()
      .from(labs)
      .where(eq(labs.id, labId))
      .limit(1)
      .for("update");
    if (
      !lab ||
      (actor.platformRole === "reseller" && lab.resellerId !== actor.resellerId)
    )
      throw new AuthError();
    if (
      actor.platformRole === "reseller" &&
      (input.resellerId !== undefined ||
        input.perTestRatePaise !== undefined ||
        input.lowBalancePaise !== undefined ||
        input.status !== undefined)
    )
      throw new AuthError();
    if (
      input.expectedResellerId !== undefined &&
      lab.resellerId !== input.expectedResellerId
    )
      throw new PublicError(
        "Lab ownership changed. Reopen Edit and review the new reseller.",
        409,
      );
    const reactivating = lab.status==="suspended" && input.status==="active";
    if (input.status !== undefined && !can(actor,"labs.suspend") && !(reactivating && can(actor,"labs.reactivate")))
      throw new AuthError(
        "Your role cannot make this status change",
      );
    if (
      input.status &&
      input.status !== lab.status &&
      !["active", "suspended"].includes(input.status)
    )
      throw new PublicError("Choose a valid lab status");
    if (input.resellerId) {
      const [seller] = await tx
        .select()
        .from(resellers)
        .where(eq(resellers.id, input.resellerId))
        .limit(1);
      if (!seller || seller.status !== "active")
        throw new PublicError("Choose an active reseller");
    }
    if (
      input.invoicePrefix !== undefined &&
      !/^[A-Za-z0-9-]{1,12}$/.test(input.invoicePrefix)
    )
      throw new PublicError(
        "Use 1–12 letters, digits or hyphens for the invoice prefix",
      );
    if (
      input.invoiceStart !== undefined &&
      (!Number.isSafeInteger(input.invoiceStart) ||
        input.invoiceStart < 1 ||
        input.invoiceStart > 999999)
    )
      throw new PublicError("Invoice start must be between 1 and 999999");
    const patch: Partial<typeof labSettings.$inferInsert> = {};
    for (const field of ["address", "gstin", "registration"] as const) {
      if (input[field] === undefined) continue;
      const value = String(input[field]).trim();
      if (value.length > (field === "address" ? 1000 : 120))
        throw new PublicError("Check " + field);
      patch[field] = value;
    }
    if (input.email !== undefined)
      patch.email = input.email.trim() ? validatedEmail(input.email) : "";
    for (const field of ["phone", "phone2"] as const) {
      if (input[field] === undefined) continue;
      const normalized = normalizeIndianMobile(input[field]!);
      if (input[field] && !normalized)
        throw new PublicError("Enter a valid Indian mobile number");
      patch[field] = normalized;
    }
    if (input.city !== undefined && input.city.trim().length > 160)
      throw new PublicError("City must fit within 160 characters");
    if (Object.keys(patch).length)
      await tx
        .insert(labSettings)
        .values({ labId, ...patch })
        .onConflictDoUpdate({ target: labSettings.labId, set: patch });
    if (
      actor.platformRole === "reseller" &&
      input.pricingPlan &&
      lab.pricingPlan === "custom" &&
      input.pricingPlan !== lab.pricingPlan
    )
      throw new AuthError();
    const destination =
      input.resellerId === undefined ? lab.resellerId : input.resellerId;
    const plan =
      input.pricingPlan ??
      (!destination && lab.pricingPlan === "reseller" ? "standard" : undefined);
    if (
      plan &&
      (plan !== lab.pricingPlan ||
        (plan === "custom" && input.slabs !== undefined))
    )
      await applyPlan(
        tx,
        labId,
        destination,
        { ...input, pricingPlan: plan },
        actor,
      );
    if (destination && destination !== lab.resellerId && (plan ?? lab.pricingPlan)==="custom") {
      const [partner]=await tx.select().from(resellers).where(eq(resellers.id,destination)).for("share");
      const {checkFloor}=await import("./pricing");
      checkFloor(await getPricingSlabs(tx,labId),partner.buySlabs ?? await getPricingSlabs(tx));
    }
    const [updated] = await tx
      .update(labs)
      .set({
        ...(input.city !== undefined ? { city: input.city.trim() } : {}),
        ...(input.name !== undefined
          ? { name: validatedName(input.name) }
          : {}),
        ...(input.resellerId !== undefined
          ? { resellerId: input.resellerId }
          : {}),
        ...(input.perTestRatePaise !== undefined
          ? { perTestRatePaise: validatedMoney(input.perTestRatePaise) }
          : {}),
        ...(input.lowBalancePaise !== undefined
          ? { lowBalancePaise: validatedMoney(input.lowBalancePaise) }
          : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(input.invoicePrefix !== undefined
          ? { invoicePrefix: input.invoicePrefix.toUpperCase() }
          : {}),
        ...(input.invoiceStart !== undefined
          ? { invoiceStart: input.invoiceStart }
          : {}),
      })
      .where(eq(labs.id, labId))
      .returning();
    await tx.insert(auditLog).values({
      labId,
      userId: actor.id,
      action: "lab.updated",
      entityId: labId,
      details: {
        fields: Object.keys(input),
        before: {
          resellerId: lab.resellerId,
          name: lab.name,
          status: lab.status,
          pricingPlan: lab.pricingPlan,
        },
        after: {
          resellerId: updated.resellerId,
          name: updated.name,
          status: updated.status,
          pricingPlan: updated.pricingPlan,
        },
      },
    });
    return updated;
  });
}

function labsFilter(actor: User, reseller?: string) {
  if (actor.platformRole === "reseller") {
    if (reseller && reseller !== actor.resellerId) throw new PublicError("Reseller not found", 404);
    return eq(labs.resellerId, actor.resellerId!);
  }
  if (!reseller) return undefined;
  if (reseller === "direct") return isNull(labs.resellerId);
  if (!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(reseller))
    throw new PublicError("Reseller not found", 404);
  return eq(labs.resellerId, reseller);
}

export async function listPlatformData(userId: string, _section?: string, reseller?: string) {
  if (["labs", "overview"].includes(_section ?? "")) {
    const due = await withPlatform(async (tx) => {
      const actor = await platformActor(tx, userId);
      if(!can(actor,"labs.view")) {
        if(_section==="labs") throw new AuthError();
        return [];
      }
      return tx
        .select({ id: labs.id })
        .from(labs)
        .where(
          and(
            eq(labs.status, "trial"),
            lte(labs.trialEndsAt, new Date()),
            labsFilter(actor, reseller),
          ),
        );
    });
    const { maintainTrial } = await import("../trials");
    for (const { id } of due) await maintainTrial(id);
  }
  return withPlatform(async (tx) => {
    const actor = await platformActor(tx, userId);
    if (_section && sectionPermission[_section] && !can(actor,sectionPermission[_section])) throw new AuthError();
    const isSuper = actor.platformRole === "super_admin";
    const isReseller = actor.platformRole === "reseller";
    const visibleLabs = await tx
      .select()
      .from(labs)
      .where(labsFilter(actor, reseller))
      .orderBy(desc(labs.createdAt));
    const labIds = visibleLabs.map((lab) => lab.id);
    const companyRows = isSuper ? await tx.select().from(labSettings) : [];
    const companySso = companyRows
      .filter((row) => row.encryptedOidc && row.oidcDomain)
      .map((row) => {
        const config = decryptSecret<{ issuer: string; clientId: string }>(
          row.encryptedOidc!,
        );
        return {
          labId: row.labId,
          domain: row.oidcDomain!,
          status: row.oidcStatus,
          issuer: config.issuer,
          clientId: config.clientId,
          revision: tokenDigest(row.encryptedOidc!),
        };
      });
    const visibleResellers = await tx
      .select()
      .from(resellers)
      .where(isReseller ? eq(resellers.id, actor.resellerId!) : undefined);
    const visibleWallets = !isReseller
      ? await tx.select().from(wallets)
      : await tx
          .select()
          .from(wallets)
          .where(
            or(
              and(
                eq(wallets.ownerType, "reseller"),
                eq(wallets.ownerId, actor.resellerId!),
              ),
              labIds.length ? inArray(wallets.labId, labIds) : undefined,
            ),
          );
    const walletIds = visibleWallets.map((wallet) => wallet.id);
    const ledger =
      (!_section || _section === "wallets") && walletIds.length
        ? await tx
            .select()
            .from(walletLedger)
            .where(inArray(walletLedger.walletId, walletIds))
            .orderBy(desc(walletLedger.createdAt))
        : [];
    const safeUsers = await tx
      .select({
        id: users.id,
        name: users.name,
        email: users.email,
        phone: users.phone,
        labId: users.labId,
        labRole: users.labRole,
        platformRole: users.platformRole,
        resellerId: users.resellerId,
        customRoleId:users.customRoleId, platformStatus:users.platformStatus,suspensionUntil:users.suspensionUntil,
        active: users.active,
        mustChangePassword: users.mustChangePassword,
        createdAt: users.createdAt,
      })
      .from(users)
      .where(
        _section === "users" ? (can(actor,"platform-users.view") ? isNotNull(users.platformRole) : sql`false`) : isReseller
          ? inArray(users.labId, labIds)
          : !isSuper
            ? or(
                inArray(users.labId, labIds),
                eq(users.platformRole, "reseller"),
              )
            : undefined,
      );
    const requests = !isReseller
      ? await tx
          .select()
          .from(deleteRequests)
          .orderBy(desc(deleteRequests.createdAt))
      : labIds.length
        ? await tx
            .select()
            .from(deleteRequests)
            .where(inArray(deleteRequests.labId, labIds))
        : [];
    const [storedSettings] = await tx
      .select()
      .from(platformSettings)
      .where(eq(platformSettings.id, 1));
    const settings = can(actor,"settings.view")
      ? {
          resellerNegative:storedSettings?.resellerNegative ?? false,
          adminCredit: storedSettings?.adminCredit ?? true,
          adminImpersonate: storedSettings?.adminImpersonate ?? false,
          defaultRatePaise: storedSettings?.defaultRatePaise ?? 0n,
          trialCreditPaise: storedSettings?.trialCreditPaise ?? 0n,
          gstDetails: storedSettings?.gstDetails ?? {},
          smtpConfigured: !!storedSettings?.encryptedSmtp,
          ssoConfigured: storedSettings?.encryptedSso
            ? Object.keys(
                decryptSecret<Record<string, unknown>>(
                  storedSettings.encryptedSso,
                ),
              )
            : [],
        }
      : null;
    const contacts = await tx
      .select({
        labId: labSettings.labId,
        address: labSettings.address,
        registration: labSettings.registration,
        gstin: labSettings.gstin,
        email: labSettings.email,
        phone: labSettings.phone,
        phone2: labSettings.phone2,
      })
      .from(labSettings)
      .where(inArray(labSettings.labId, labIds));
    const overrides = await tx
      .select()
      .from(pricingSlabs)
      .where(inArray(pricingSlabs.labId, labIds))
      .orderBy(pricingSlabs.from);
    const defaults = await getPricingSlabs(tx);
    const counts = await tx
      .select()
      .from(counters)
      .where(
        and(
          inArray(counters.labId, labIds),
          eq(counters.key, "report-month:" + reportMonth()),
        ),
      );
    const names = new Map(
      (
        await tx
          .select({ id: users.id, name: users.name, email: users.email })
          .from(users)
          .where(
            inArray(
              users.id,
              ledger.flatMap((row) => (row.userId ? [row.userId] : [])),
            ),
          )
      ).map((u) => [u.id, u.name || u.email]),
    );
    return {
      adminCredit:
        can(actor,"wallets.add-credit") && (actor.platformRole!=="admin" || (storedSettings?.adminCredit ?? true)),
      earnings: isReseller ? (await tx.select({
        reports:sql<number>`coalesce((select reports from ${resellerMonths} where ${resellerMonths.resellerId}=${actor.resellerId!} and ${resellerMonths.month}=${reportMonth()}),0)`,
        cost:sql<string>`coalesce(-sum(${walletLedger.amountPaise}),0)::text`,
        margin:sql<string>`coalesce(sum(${walletLedger.marginPaise}),0)::text`
      }).from(walletLedger).where(and(eq(walletLedger.resellerId,actor.resellerId!),isNull(walletLedger.labId),eq(walletLedger.pricingMonth,reportMonth()))))[0] : undefined,
      mayImpersonate:
        (can(actor,"labs.login-as") || can(actor,"resellers.login-as")) && (actor.platformRole!=="admin" || !!storedSettings?.adminImpersonate),
      mayAdjust: hasPlatformPermission(actor, "wallets.adjust"),
      notifications: isSuper
        ? await tx
            .select()
            .from(notifications)
            .orderBy(desc(notifications.createdAt))
            .limit(200)
        : [],
      pricingSlabs: defaults,
      labPricingSlabs: can(actor,"pricing.view") && !isReseller ? await tx.select().from(pricingSlabs) : [],
      labs: (can(actor,"labs.view") || can(actor,"pricing.view") ? visibleLabs : []).map((lab) => {
        const slabs = overrides.filter((s) => s.labId === lab.id);
        const count = counts.find((c) => c.labId === lab.id)?.value ?? 0;
        return {
          ...lab,
          ...contacts.find((c) => c.labId === lab.id),
          slabs,
          currentSlab: slabForReport(slabs.length ? slabs : visibleResellers.find(r=>r.id===lab.resellerId)?.sellSlabs ?? visibleResellers.find(r=>r.id===lab.resellerId)?.buySlabs ?? defaults, count + 1)
            .name,
        };
      }),
      companySso,
      resellers: can(actor,"resellers.view") || isReseller ? visibleResellers :
        can(actor,"labs.view") ? visibleResellers.map(({id,name,resellerCode})=>({id,name,resellerCode})) : [],
      roles: can(actor,"roles.manage") || can(actor,"platform-users.view") ? await tx.select().from(platformRoles).orderBy(platformRoles.name) : [],
      audit: _section==="audit" && can(actor,"audit.view") ? await tx.select().from(auditLog).orderBy(desc(auditLog.createdAt)).limit(200) : [],
      users: _section==="users" ? safeUsers : safeUsers.filter(u=>u.labId
        ? can(actor,"labs.edit") || can(actor,"labs.login-as")
        : u.platformRole==="reseller" && (can(actor,"resellers.login-as") || can(actor,"resellers.edit") || isSuper)),
      wallets: can(actor,"wallets.view") ? visibleWallets.map(w=>{
        const lab=w.ownerType==="lab"?visibleLabs.find(l=>l.id===w.ownerId):undefined;
        const partner=visibleResellers.find(r=>r.id===(lab?.resellerId ?? w.ownerId));
        return {...w,name:lab?.name ?? partner?.name,resellerId:lab?.resellerId,partnerName:partner?.name,partnerCode:partner?.resellerCode};
      }) : [],
      ledger: (can(actor,"wallets.view") ? ledger : []).map((row) => ({
        ...row,
        actorName: row.userId ? names.get(row.userId) || "Staff" : "System",
      })),
      deleteRequests: can(actor,"labs.delete-request") ? requests : [],
      settings,
      enquiries: can(actor,"leads.view")
        ? await tx
            .select()
            .from(enquiries)
            .orderBy(desc(enquiries.createdAt))
            .limit(500)
        : [],
    };
  });
}

export async function approveCompanySso(
  userId: string,
  labId: string,
  domain: string,
  revision: string,
) {
  return withPlatform(async (tx) => {
    await platformActor(tx, userId, undefined, "settings.edit");
    const [settings] = await tx
      .select()
      .from(labSettings)
      .where(eq(labSettings.labId, labId))
      .for("update");
    if (
      !settings?.encryptedOidc ||
      !settings.oidcDomain ||
      settings.oidcDomain !== domain ||
      tokenDigest(settings.encryptedOidc) !== revision
    )
      throw new PublicError(
        "Company sign-in changed. Refresh and review the saved configuration.",
      );
    await tx
      .update(labSettings)
      .set({ oidcStatus: "approved" })
      .where(eq(labSettings.labId, labId));
    await tx.insert(auditLog).values({
      labId,
      userId,
      action: "settings.company_sso_approved",
      entityId: settings.id,
      details: { domain },
    });
    return { ok: true };
  });
}
