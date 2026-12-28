import { readSignInSettings } from "./auth/sign-in-settings";
import { requiresPasswordChange } from "@/server/auth/session";
import { and, desc, eq, ne, sql } from "drizzle-orm";
import { domainToASCII } from "node:url";
import { normalizeIndianMobile } from "../lib/phone";
import {
  auditLog,
  labSettings,
  labs,
  rolePermissions,
  signatories,
  users,
  type PrintSettings,
  type User,
} from "./db/schema";
import { withLab, withPlatform, type Tx } from "./db/tenant";
import {
  ALL_PERMISSIONS,labGrants,
  AuthError,
  requirePermissionForUser,
  type Permission,
} from "./auth/permissions";
import {
  createInvitationInTransaction,
  sendInvitationEmail,
} from "./auth/invitations";
import { encryptSecret, decryptSecret } from "./auth/crypto";
import { PublicError } from "./http-error";
import { readLabAsset } from "./storage";

const staffFields = {
  id: users.id,
  name: users.name,
  email: users.email,
  phone: users.phone,
  labRole: users.labRole,
  active: users.active,
};
const roles = ["owner", "reception", "technician", "pathologist"];
function text(
  value: unknown,
  label: string,
  max = 160,
  required = false,
): string {
  if (typeof value !== "string") {
    if (required) throw new PublicError(`${label} is required`);
    return "";
  }
  const result = value.trim();
  if ((required && !result) || result.length > max)
    throw new PublicError(
      `Enter ${label.toLowerCase()} of up to ${max} characters`,
    );
  return result;
}
function phone(value: unknown) {
  const raw = text(value, "Mobile number", 40);
  const result = raw ? normalizeIndianMobile(raw) : null;
  if (raw && !result)
    throw new PublicError("Enter a valid Indian mobile number");
  return result;
}
function email(value: unknown) {
  const result = text(value, "Email", 254).toLowerCase();
  if (result && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result))
    throw new PublicError("Enter a valid email address");
  return result;
}
async function authorize(
  tx: Tx,
  labId: string,
  userId: string,
  permission: Permission,
  platform = false,
) {
  const [actor] = await tx
    .select()
    .from(users)
    .where(and(eq(users.id, userId), eq(users.labId, labId)))
    .limit(1);
  const [lab] = await tx.select().from(labs).where(eq(labs.id, labId)).limit(1);
  if (
    !actor?.active ||
    (await requiresPasswordChange(tx, actor)) ||
    !lab ||
    !["active", "trial", "trial_expired"].includes(lab.status)
  )
    throw new AuthError();
  if (platform)
    await tx.execute(sql`select set_config('app.lab_id', ${labId}, true)`);
  await requirePermissionForUser(tx, actor, permission);
  return { actor, lab };
}
async function log(
  tx: Tx,
  labId: string,
  userId: string,
  action: string,
  entityId: string,
  details: Record<string, unknown> = {},
) {
  await tx
    .insert(auditLog)
    .values({ labId, userId, action, entityId, details });
}
async function asset(labId: string, value: unknown) {
  const path = text(value, "Image path", 250);
  if (path) await readLabAsset(labId, path);
  return path;
}

export async function getSettingsData(
  labId: string,
  userId: string,
  section = "lab",
) {
  return withLab(labId, async (tx) => {
    const permission = ["staff", "roles"].includes(section)
      ? "users.manage"
      : section === "activity"
        ? "audit.view"
        : "settings.manage";
    const { lab,actor } = await authorize(tx, labId, userId, permission);
    const available=await labGrants(tx,actor);
    const [settings] = await tx
      .select()
      .from(labSettings)
      .where(eq(labSettings.labId, labId))
      .limit(1);
    if (!settings) throw new PublicError("Lab settings are unavailable");
    const { encryptedOidc, ...safeSettings } = settings;
    let companySso: {
      issuer: string;
      clientId: string;
      domain: string;
    } | null = null;
    if (encryptedOidc) {
      const saved = decryptSecret<{ issuer: string; clientId: string }>(
        encryptedOidc,
      );
      companySso = {
        issuer: saved.issuer,
        clientId: saved.clientId,
        domain: settings.oidcDomain ?? "",
      };
    }
    return {
      lab: { id: lab.id, name: lab.name, customerCode: lab.customerCode },
      settings: safeSettings,available,
      signatories: await tx
        .select()
        .from(signatories)
        .orderBy(signatories.name),
      staff: available.includes("users.manage")||section==="print"?await tx
        .select(staffFields)
        .from(users)
        .where(eq(users.labId, labId))
        .orderBy(users.name):[],
      permissions: available.includes("users.manage")?await tx.select().from(rolePermissions):[],
      activity: available.includes("audit.view")?await tx
        .select({
          id: auditLog.id,
          action: auditLog.action,
          impersonatedBy: sql<string|null>`${auditLog.details}->>'impersonatedBy'`,
          entityId: auditLog.entityId,
          userId: auditLog.userId,
          createdAt: auditLog.createdAt,
        })
        .from(auditLog)
        .orderBy(desc(auditLog.createdAt))
        .limit(200):[],
      companySsoConfigured: !!encryptedOidc,
      companySso,
    };
  });
}
export type SettingsData = Awaited<ReturnType<typeof getSettingsData>>;

export async function saveLabSettings(
  labId: string,
  input: {
    name?: string;
    address?: string;
    email?: string;
    phone?: string;
    phone2?: string;
    gstin?: string;
    registration?: string;
    nabl?: string;
    iso?: string;
    allowSinglePersonApproval?: boolean;
    requirePayment?: boolean;
    accent?: string;
  },
  userId: string,
) {
  const patch: Partial<typeof labSettings.$inferInsert> = {};
  if (input.address !== undefined)
    patch.address = text(input.address, "Address", 1000);
  if (input.email !== undefined) patch.email = email(input.email);
  if (input.phone !== undefined) patch.phone = phone(input.phone);
  if (input.phone2 !== undefined) patch.phone2 = phone(input.phone2);
  for (const field of ["gstin", "registration", "nabl", "iso"] as const)
    if (input[field] !== undefined)
      patch[field] = text(input[field], field.toUpperCase(), 120) || null;
  if (input.requirePayment !== undefined) {
    if (typeof input.requirePayment !== "boolean")
      throw new PublicError("Choose a valid payment workflow");
    patch.requirePayment = input.requirePayment;
  }
  if (input.accent !== undefined) {
    if (!/^#[a-f\d]{6}$/i.test(input.accent))
      throw new PublicError("Choose a valid accent colour");
    patch.accent = input.accent;
  }
  const name =
    input.name !== undefined
      ? text(input.name, "Lab name", 160, true)
      : undefined;
  // Lab identity belongs to the platform table; this narrow, authorized path
  // updates only this lab and its settings atomically.
  return withPlatform(async (tx) => {
    const {actor}=await authorize(tx, labId, userId, "settings.manage", true);
    await tx
      .select({ id: labs.id })
      .from(labs)
      .where(eq(labs.id, labId))
      .for("update");
    if(input.allowSinglePersonApproval!==undefined){
      if(actor.labRole!=="owner") throw new AuthError();
      if(typeof input.allowSinglePersonApproval!=="boolean") throw new PublicError("Choose an approval policy");
      const [previous]=await tx.select().from(labSettings).where(eq(labSettings.labId,labId)).for("update");
      patch.allowSinglePersonApproval=input.allowSinglePersonApproval;
      if(previous?.allowSinglePersonApproval!==input.allowSinglePersonApproval)await log(tx,labId,userId,"settings.single_person_approval",labId,{before:previous?.allowSinglePersonApproval,after:input.allowSinglePersonApproval});
    }
    if (name !== undefined)
      await tx.update(labs).set({ name }).where(eq(labs.id, labId));
    if (Object.keys(patch).length)
      await tx
        .update(labSettings)
        .set(patch)
        .where(eq(labSettings.labId, labId));
    await log(tx, labId, userId, "settings.lab_saved", labId, {
      fields: [...Object.keys(patch), ...(name !== undefined ? ["name"] : [])],
    });
    return { ok: true };
  });
}

export async function savePrintSettings(
  labId: string,
  input: PrintSettings,
  userId: string,
) {
  const patch: PrintSettings = {};
  if (input.template !== undefined) {
    if (!["modern", "classic", "classic-legacy", "letterhead"].includes(input.template))
      throw new PublicError("Choose a valid print template");
    patch.template = input.template;
  }
  if (input.letterheadMode !== undefined) {
    if (!["branded", "image", "space", "none"].includes(input.letterheadMode)) throw new PublicError("Choose a valid paper option");
    patch.letterheadMode = input.letterheadMode;
  }
  if (input.footerMode !== undefined) {
    if (!["image", "space", "none"].includes(input.footerMode)) throw new PublicError("Choose a valid paper option");
    patch.footerMode = input.footerMode;
  }
  for (const field of ["letterheadHeight", "footerHeight"] as const) {
    const value = input[field];
    if (value !== undefined) {
      if (!Number.isFinite(value) || value < 0 || value > 55) throw new PublicError("Paper space must be between 0 and 55 mm");
      patch[field] = value;
    }
  }
  for (const field of ["footerImage", "accreditationLogo"] as const)
    if (input[field] !== undefined) patch[field] = await asset(labId, input[field]);
  if (input.accreditationNumber !== undefined) patch.accreditationNumber = text(input.accreditationNumber, "Accreditation number", 120);
  if (input.mode !== undefined) {
    if (!["colour", "greyscale", "monochrome"].includes(input.mode))
      throw new PublicError("Choose a valid print colour mode");
    patch.mode = input.mode;
  }
  if (input.summaryLanguage !== undefined) {
    if (!["en","hi","both"].includes(input.summaryLanguage)) throw new PublicError("Choose a supported summary language");
    patch.summaryLanguage=input.summaryLanguage;
  }
  if (input.receipt !== undefined) {
    if (!["a4", "80mm"].includes(input.receipt))
      throw new PublicError("Choose a valid receipt size");
    patch.receipt = input.receipt;
  }
  for (const field of [
    "header",
    "footer",
    "qr",
    "barcode",
    "colours",
    "method",
    "testPages", "showFlags", "showPanel",
    "combined", "departmentPages", "compact", "includeSummary",
    "collectionTime",
    "tat",
    "billOfSupply",
  ] as const)
    if (input[field] !== undefined) {
      if (typeof input[field] !== "boolean")
        throw new PublicError("Choose valid print options");
      patch[field] = input[field];
    }
  for (const field of [
    "topMm",
    "bottomMm",
    "labelWidth",
    "labelHeight",
  ] as const)
    if (input[field] !== undefined) {
      if (!Number.isFinite(input[field]))
        throw new PublicError("Enter valid print dimensions");
      patch[field] = input[field];
    }
  if(input.footerLines!==undefined) patch.footerLines=text(input.footerLines,"Footer lines",600);
  if(input.noteText!==undefined) patch.noteText=text(input.noteText,"Highlighted note",180);
  if(input.noteColour!==undefined){
    if(!/^#[0-9a-f]{6}$/i.test(input.noteColour))throw new PublicError("Use a six-digit hex colour");
    patch.noteColour=input.noteColour;
  }
  if (input.disclaimer !== undefined)
    patch.disclaimer = text(input.disclaimer, "Footer disclaimer", 3000);
  if (input.watermark !== undefined)
    patch.watermark = text(input.watermark, "Watermark", 120);
  if (input.logo !== undefined) patch.logo = await asset(labId, input.logo);
  if (input.letterhead !== undefined)
    patch.letterhead = await asset(labId, input.letterhead);
  return withLab(labId, async (tx) => {
    await authorize(tx, labId, userId, "settings.manage");
    const [current] = await tx
      .select()
      .from(labSettings)
      .where(eq(labSettings.labId, labId))
      .for("update");
    if (!current) throw new PublicError("Lab settings are unavailable");
    const print = { ...current.print, ...patch };
    const top = print.topMm ?? 16,
      bottom = print.bottomMm ?? 22;
    if (
      top < 5 ||
      top > 100 ||
      bottom < 10 ||
      bottom > 90 ||
      top + bottom > 180 ||
      (print.labelWidth ?? 50) < 20 ||
      (print.labelWidth ?? 50) > 150 ||
      (print.labelHeight ?? 25) < 10 ||
      (print.labelHeight ?? 25) > 100
    )
      throw new PublicError("Check the print margins and label dimensions");
    await tx
      .update(labSettings)
      .set({ print })
      .where(eq(labSettings.labId, labId));
    await log(tx, labId, userId, "settings.print_saved", current.id);
    return { ok: true };
  });
}

export async function saveSignatory(
  labId: string,
  input: {
    id?: string;
    userId?: string | null;
    name: string;
    qualification?: string;
    designation?: string;
    registration?: string;
    image?: string;
    alwaysPrint?: boolean;
  },
  userId: string,
) {
  const name = text(input.name, "Signatory name", 160, true);
  const qualification = text(input.qualification, "Qualification", 300);
  const image =
    input.image !== undefined ? await asset(labId, input.image) : undefined;
  if (input.alwaysPrint !== undefined && typeof input.alwaysPrint !== "boolean")
    throw new PublicError("Choose a valid signature option");
  return withLab(labId, async (tx) => {
    await authorize(tx, labId, userId, "settings.manage");
    await tx
      .select({ id: labSettings.id })
      .from(labSettings)
      .where(eq(labSettings.labId, labId))
      .for("update");
    const all = await tx.select().from(signatories);
    const existing = input.id ? all.find((row) => row.id === input.id) : null;
    if (input.id && !existing)
      throw new PublicError("Signatory not found", 404);
    if (!existing && all.length >= 4)
      throw new PublicError("A lab can have at most four signatories");
    if (input.userId) {
      const [staff] = await tx
        .select({ id: users.id })
        .from(users)
        .where(
          and(
            eq(users.id, input.userId),
            eq(users.labId, labId),
            eq(users.active, true),
          ),
        )
        .limit(1);
      if (!staff) throw new PublicError("Choose active staff from this lab");
    }
    const values = {
      name,
      qualification,
      designation: input.designation === undefined ? undefined : text(input.designation, "Designation", 160),
      registration: input.registration === undefined ? undefined : text(input.registration, "Registration number", 120),
      userId: input.userId || null,
      alwaysPrint: input.alwaysPrint ?? false,
      ...(image !== undefined ? { image: image || null } : {}),
    };
    const [saved] = existing
      ? await tx
          .update(signatories)
          .set(values)
          .where(eq(signatories.id, existing.id))
          .returning()
      : await tx
          .insert(signatories)
          .values({ labId, ...values })
          .returning();
    await log(tx, labId, userId, "settings.signatory_saved", saved.id);
    return saved;
  });
}

export async function inviteStaff(
  labId: string,
  input: { name: string; email: string; phone?: string; labRole: string },
  userId: string,
) {
  const name = text(input.name, "Name", 140, true);
  const address = email(input.email);
  if (!address) throw new PublicError("Email is required");
  const mobile = phone(input.phone);
  if (!roles.includes(input.labRole))
    throw new PublicError("Choose a valid staff role");
  const result = await withPlatform(async (tx) => {
    const { actor } = await authorize(tx, labId, userId, "users.manage", true);
    if (input.labRole === "owner" && actor.labRole !== "owner")
      throw new AuthError();
    const [existing] = await tx
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, address))
      .limit(1);
    if (existing)
      throw new PublicError("This email already belongs to an account");
    const [staff] = await tx
      .insert(users)
      .values({
        labId,
        name,
        email: address,
        phone: mobile,
        labRole: input.labRole,
        mustChangePassword: true,
      })
      .returning(staffFields);
    const token = await createInvitationInTransaction(tx, staff.id);
    await log(tx, labId, userId, "settings.staff_invited", staff.id, {
      role: input.labRole,
    });
    return { staff, token };
  });
  let inviteDelivery: "sent" | "pending" = "sent";
  try {
    await sendInvitationEmail(result.staff.email, result.token);
  } catch {
    inviteDelivery = "pending";
  }
  return { ...result.staff, inviteDelivery };
}

export async function updateStaff(
  labId: string,
  input: {
    id: string;
    name: string;
    phone?: string;
    labRole: string;
    active: boolean;
  },
  userId: string,
) {
  const name = text(input.name, "Name", 140, true);
  const mobile = phone(input.phone);
  if (!roles.includes(input.labRole) || typeof input.active !== "boolean")
    throw new PublicError("Choose valid staff settings");
  return withPlatform(async (tx) => {
    const { actor } = await authorize(tx, labId, userId, "users.manage", true);
    const currentStaff = await tx
      .select()
      .from(users)
      .where(eq(users.labId, labId))
      .orderBy(users.id)
      .for("update");
    const current = currentStaff.find((row) => row.id === input.id);
    if (!current) throw new PublicError("Staff record not found", 404);
    if (
      (current.labRole === "owner" || input.labRole === "owner") &&
      actor.labRole !== "owner"
    )
      throw new AuthError();
    if (
      current.labRole === "owner" &&
      (!input.active || input.labRole !== "owner") &&
      currentStaff.filter((row) => row.active && row.labRole === "owner")
        .length <= 1
    )
      throw new PublicError("Keep at least one active lab owner");
    const [saved] = await tx
      .update(users)
      .set({
        name,
        phone: mobile,
        labRole: input.labRole,
        active: input.active,
      })
      .where(and(eq(users.id, input.id), eq(users.labId, labId)))
      .returning(staffFields);
    await log(tx, labId, userId, "settings.staff_updated", saved.id, {
      role: input.labRole,
      active: input.active,
    });
    return saved;
  });
}
export async function resendStaffInvitation(
  labId: string,
  staffId: string,
  userId: string,
) {
  const result = await withPlatform(async (tx) => {
    await authorize(tx, labId, userId, "users.manage", true);
    const [staff] = await tx
      .select(staffFields)
      .from(users)
      .where(and(eq(users.id, staffId), eq(users.labId, labId)))
      .limit(1);
    if (!staff?.active)
      throw new PublicError("Choose active staff from this lab");
    const token = await createInvitationInTransaction(tx, staff.id);
    await log(tx, labId, userId, "settings.staff_reinvited", staff.id);
    return { staff, token };
  });
  let inviteDelivery: "sent" | "pending" = "sent";
  try {
    await sendInvitationEmail(result.staff.email, result.token);
  } catch {
    inviteDelivery = "pending";
  }
  return { ...result.staff, inviteDelivery };
}
export async function saveRolePermission(
  labId: string,
  input: { role: string; permission: string; enabled: boolean },
  userId: string,
) {
  if (
    !["reception", "technician", "pathologist"].includes(input.role) ||
    !ALL_PERMISSIONS.includes(input.permission as Permission) ||
    typeof input.enabled !== "boolean"
  )
    throw new PublicError("Choose a valid role permission");
  return withLab(labId, async (tx) => {
    const { actor } = await authorize(tx, labId, userId, "users.manage");
    if (actor.labRole !== "owner") throw new AuthError();
    await tx
      .insert(rolePermissions)
      .values({
        labId,
        role: input.role,
        permission: input.permission,
        enabled: input.enabled,
      })
      .onConflictDoUpdate({
        target: [
          rolePermissions.labId,
          rolePermissions.role,
          rolePermissions.permission,
        ],
        set: { enabled: input.enabled },
      });
    await log(tx, labId, userId, "settings.role_permission_saved", input.role, {
      permission: input.permission,
      enabled: input.enabled,
    });
    return { ok: true };
  });
}
export async function saveCompanySso(
  labId: string,
  input: {
    domain: string;
    issuer: string;
    clientId: string;
    clientSecret?: string;
  },
  userId: string,
) {
  const domain = domainToASCII(
    text(input.domain, "Email domain", 253, true).toLowerCase(),
  );
  if (!/^(?:[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?\.)+[a-z]{2,63}$/.test(domain))
    throw new PublicError("Enter a valid company email domain");
  const issuer = text(input.issuer, "Issuer URL", 1000, true);
  let url: URL;
  try {
    url = new URL(issuer);
  } catch {
    throw new PublicError("Enter a valid HTTPS issuer URL");
  }
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.hash ||
    url.search
  )
    throw new PublicError("Enter a valid HTTPS issuer URL");
  const clientId = text(input.clientId, "Client ID", 300, true);
  const clientSecret = text(input.clientSecret, "Client secret", 2000);
  return withPlatform(async (tx) => {
    await authorize(tx, labId, userId, "settings.manage", true);
    const [current] = await tx
      .select()
      .from(labSettings)
      .where(eq(labSettings.labId, labId))
      .for("update");
    if (!current) throw new PublicError("Lab settings are unavailable");
    const [duplicate] = await tx
      .select({ id: labSettings.id })
      .from(labSettings)
      .where(
        and(eq(labSettings.oidcDomain, domain), ne(labSettings.labId, labId)),
      )
      .limit(1);
    const staff = (await readSignInSettings(tx)).company?.domains;
    if (duplicate || staff?.includes(domain))
      throw new PublicError("This email domain is already configured");
    const previous = current.encryptedOidc
      ? decryptSecret<{ clientSecret: string }>(current.encryptedOidc)
      : null;
    const secret = clientSecret || previous?.clientSecret;
    if (!secret) throw new PublicError("Client secret is required");
    await tx
      .update(labSettings)
      .set({
        oidcDomain: domain,
        oidcStatus: "pending",
        encryptedOidc: encryptSecret({
          issuer: url.toString().replace(/\/$/, ""),
          clientId,
          clientSecret: secret,
        }),
      })
      .where(eq(labSettings.labId, labId));
    await log(tx, labId, userId, "settings.company_sso_saved", current.id);
    return { ok: true };
  });
}
