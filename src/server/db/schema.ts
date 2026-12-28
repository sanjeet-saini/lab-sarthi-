import {
  pgTable,
  uuid,
  text,
  integer,
  numeric,
  bigint,
  boolean,
  timestamp,
  jsonb,
  uniqueIndex,
  unique,
  primaryKey,
} from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
const id = () => uuid("id").primaryKey().defaultRandom();
const time = () =>
  timestamp("created_at", { withTimezone: true }).notNull().defaultNow();
const labId = () =>
  uuid("lab_id")
    .notNull()
    .references(() => labs.id);
const money = (name: string) =>
  bigint(name, { mode: "bigint" })
    .notNull()
    .default(sql`0`);
export const resellers = pgTable("resellers", {
  buySlabs: jsonb("buy_slabs").$type<import("@/lib/pricing").PricingSlab[]>(),
  sellSlabs: jsonb("sell_slabs").$type<import("@/lib/pricing").PricingSlab[]>(),
  resellerCode:text("reseller_code").notNull().default(sql`('LS-R'||nextval('reseller_number'))`),
  id: id(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  phone: text("phone"),
  costPaise: money("cost_paise"),
  defaultRatePaise: money("default_rate_paise"),
  status: text("status").notNull().default("active"),
  createdAt: time(),
});
export const resellerMonths = pgTable("reseller_months", {
  resellerId: uuid("reseller_id").notNull(), month: text("month").notNull(), reports: integer("reports").notNull(),
});
export const labs = pgTable("labs", {
  customerCode: text("customer_code")
    .notNull()
    .default(sql`('LS-C'||nextval('lab_customer_number'))`),
  pricingPlan: text("pricing_plan").notNull().default("standard"),
  slug: text("slug"),
  city: text("city").notNull().default(""),
  trialStartedAt: timestamp("trial_started_at", { withTimezone: true }),
  trialEndsAt: timestamp("trial_ends_at", { withTimezone: true }),
  paidTopUpAt: timestamp("paid_top_up_at", { withTimezone: true }),
  id: id(),
  name: text("name").notNull(),
  resellerId: uuid("reseller_id").references(() => resellers.id),
  perTestRatePaise: money("per_test_rate_paise"),
  lowBalancePaise: money("low_balance_paise"),
  invoicePrefix: text("invoice_prefix").notNull().default("LAB"),
  invoiceStart: integer("invoice_start").notNull().default(1),
  status: text("status").notNull().default("active"),
  createdAt: time(),
});
export const platformRoles = pgTable("platform_roles",{
  id:id(), name:text("name").notNull(),description:text("description").notNull().default(""),
  permissions:jsonb("permissions").$type<string[]>().notNull().default([]),
});
export const users = pgTable("users", {
  id: id(),
  labId: uuid("lab_id").references(() => labs.id),
  resellerId: uuid("reseller_id").references(() => resellers.id),
  customRoleId:uuid("custom_role_id").references(()=>platformRoles.id),
  platformGrants:jsonb("platform_grants").$type<string[]>().notNull().default([]),
  platformStatus:text("platform_status").notNull().default("active"),
  suspensionUntil:timestamp("suspension_until",{withTimezone:true}),
  platformRole: text("platform_role"),
  labRole: text("lab_role"),
  name: text("name").notNull().default(""),
  email: text("email").notNull().unique(),
  phone: text("phone"),
  passwordHash: text("password_hash"),
  mustChangePassword: boolean("must_change_password").notNull().default(false),
  active: boolean("active").notNull().default(true),
  createdAt: time(),
});
export const sessions = pgTable("sessions", {
  parentId: text("parent_id"),
  impersonatorId:uuid("impersonator_id").references(()=>users.id),
  id: text("id").primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  createdAt: time(),
});
export const loginCodes = pgTable("login_codes", {
  id: id(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id),
  identifier: text("identifier").notNull(),
  digest: text("digest").notNull(),
  attempts: integer("attempts").notNull().default(0),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  consumed: boolean("consumed").notNull().default(false),
  createdAt: time(),
});
export const invitations = pgTable("invitations", {
  purpose: text("purpose").notNull().default("invite"),
  id: id(),
  digest: text("digest").notNull().unique(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  consumed: boolean("consumed").notNull().default(false),
  createdAt: time(),
});
export const platformSettings = pgTable("platform_settings", {
  id: integer("id").primaryKey().default(1),
  defaultRatePaise: money("default_rate_paise"),
  trialCreditPaise: money("trial_credit_paise").default(sql`10000`),
  adminCredit:boolean("admin_credit").notNull().default(true),
  adminImpersonate:boolean("admin_impersonate").notNull().default(false),
  resellerNegative:boolean("reseller_negative").notNull().default(false),
  waFee: integer("wa_fee_paise").notNull().default(0),
  msg91Whatsapp: text("msg91_whatsapp"),
  encryptedSmtp: text("encrypted_smtp"),
  encryptedSso: text("encrypted_sso"),
  gstDetails: jsonb("gst_details")
    .$type<Record<string, string>>()
    .notNull()
    .default({}),
});
export const waAccounts = pgTable("whatsapp_accounts", {
 labId: uuid("lab_id").primaryKey(), status:text("status").notNull().default("disconnected"), wanted:boolean("wanted").notNull().default(false),
 notice:boolean("notice").notNull().default(false), qr:text("qr"), linkedNumber:text("linked_number"), linkedName:text("linked_name"),
 meta:text("meta"), metaHint:text("meta_hint"), templates:jsonb("templates").$type<{name:string;language:string;body:string;compatible:boolean}[]>().notNull().default([]),
 settings:jsonb("settings").$type<import("@/lib/wa-messages").WaSettings>().notNull().default({}),
});
export const waJobs = pgTable("whatsapp_jobs", {
 id:id(), labId:labId(), reportId:uuid("report_id"), recipient:text("recipient").notNull(), phone:text("phone"), body:text("body").notNull(),
 status:text("status").notNull().default("pending"), attempts:integer("attempts").notNull().default(0), provider:text("provider"), fallbackProvider:text("fallback_provider"), messageId:text("message_id"),
 error:text("error"), createdAt:time(), updatedAt:timestamp("updated_at",{withTimezone:true}).notNull().defaultNow(),
});
export const deleteRequests = pgTable("delete_requests", {
  id: id(),
  labId: labId(),
  requestedBy: uuid("requested_by")
    .notNull()
    .references(() => users.id),
  reason: text("reason").notNull(),
  status: text("status").notNull().default("pending"),
  approvedBy: uuid("approved_by").references(() => users.id),
  createdAt: time(),
});
export const wallets = pgTable(
  "wallets",
  {
    id: id(),
    labId: uuid("lab_id").references(() => labs.id),
    ownerType: text("owner_type").notNull(),
    ownerId: uuid("owner_id").notNull(),
    balancePaise: money("balance_paise"),
    trialCreditRemainingPaise: money("trial_credit_remaining_paise"),
    createdAt: time(),
  },
  (t) => [
    unique("wallet_owner").on(t.ownerType, t.ownerId),
    unique("wallet_lab_id").on(t.labId, t.id),
  ],
);
export const walletLedger = pgTable("wallet_ledger", {
  resellerId: uuid("reseller_id").references(() => resellers.id),
  marginPaise: bigint("margin_paise", {mode:"bigint"}),
  paymentMode:text("payment_mode"),
  paymentReference:text("payment_reference"),
  trialAmountPaise: money("trial_amount_paise"),
  id: id(),
  labId: uuid("lab_id").references(() => labs.id),
  walletId: uuid("wallet_id")
    .notNull()
    .references(() => wallets.id),
  type: text("type").notNull(),
  amountPaise: money("amount_paise"),
  gstPaise: money("gst_paise"),
  reportRatePaise: bigint("report_rate_paise", { mode: "bigint" }),
  reportNumber: integer("report_number"),
  pricingMonth: text("pricing_month"),
  ref: text("ref"),
  reason: text("reason").notNull(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id),
  createdAt: time(),
});
export type PrintSettings = {
  template?: "modern" | "classic" | "classic-legacy" | "letterhead";
  previousTemplate?: "modern" | "classic-legacy" | "letterhead";
  letterhead?: string;
  letterheadMode?: "branded" | "image" | "space" | "none";
  footerMode?: "image" | "space" | "none";
  letterheadHeight?: number;
  footerHeight?: number;
  footerImage?: string;
  accreditationLogo?: string;
  accreditationNumber?: string;
  testPages?: boolean;
  showFlags?: boolean;
  showPanel?: boolean;
  logo?: string;
  topMm?: number;
  bottomMm?: number;
  header?: boolean;
  footer?: boolean;
  qr?: boolean;
  barcode?: boolean;
  colours?: boolean;
  method?: boolean;
  watermark?: string;
  footerLines?: string;
  noteText?: string;
  noteColour?: string;
  disclaimer?: string;
  receipt?: "a4" | "80mm";
  mode?: "colour" | "greyscale" | "monochrome";
  combined?: boolean;
  compact?: boolean;
  departmentPages?: boolean;
  includeSummary?: boolean;
  summaryLanguage?: "en" | "hi" | "both";
  collectionTime?: boolean;
  tat?: boolean;
  billOfSupply?: boolean;
  labelWidth?: number;
  labelHeight?: number;
};
export const labSettings = pgTable(
  "lab_settings",
  {
    id: id(),
    labId: labId().unique(),
    address: text("address").notNull().default(""),
    email: text("email").notNull().default(""),
    phone: text("phone"),
    phone2: text("phone2"),
    gstin: text("gstin"),
    registration: text("registration"),
    nabl: text("nabl"),
    iso: text("iso"),
    allowSinglePersonApproval: boolean("allow_single_person_approval").notNull().default(false),
    requirePayment: boolean("require_payment").notNull().default(false),
    rangesAcknowledged: boolean("ranges_acknowledged").notNull().default(false),
    print: jsonb("print").$type<PrintSettings>().notNull().default({template:"classic"}),
    encryptedOidc: text("encrypted_oidc"),
    oidcDomain: text("oidc_domain"),
    oidcStatus: text("oidc_status").notNull().default("pending"),
    accent: text("accent").notNull().default("#0d9488"),
  },
  (t) => [
    uniqueIndex("lab_oidc_domain_unique")
      .on(sql`lower(${t.oidcDomain})`)
      .where(sql`${t.oidcDomain} IS NOT NULL`),
  ],
);
export const signatories = pgTable("signatories", {
  id: id(),
  labId: labId(),
  userId: uuid("user_id").references(() => users.id),
  name: text("name").notNull(),
  designation: text("designation"),
  registration: text("registration"),
  qualification: text("qualification").notNull().default(""),
  image: text("image"),
  alwaysPrint: boolean("always_print").notNull().default(false),
});
export const rolePermissions = pgTable(
  "role_permissions",
  {
    labId: labId(),
    role: text("role").notNull(),
    permission: text("permission").notNull(),
    enabled: boolean("enabled").notNull(),
  },
  (t) => [primaryKey({ columns: [t.labId, t.role, t.permission] })],
);
export const auditLog = pgTable("audit_log", {
  id: id(),
  labId: uuid("lab_id").references(()=>labs.id),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id),
  action: text("action").notNull(),
  entityId: text("entity_id"),
  details: jsonb("details")
    .$type<Record<string, unknown>>()
    .notNull()
    .default({}),
  createdAt: time(),
});
export const doctors = pgTable(
  "doctors",
  {
    id: id(),
    labId: labId(),
    name: text("name").notNull(),
    phone: text("phone"),
    email: text("email"),
    qualification: text("qualification"),
    registration: text("registration"),
    clinic: text("clinic"),
    createdAt: time(),
  },
  (t) => [unique().on(t.labId, t.id)],
);
export const patients = pgTable(
  "patients",
  {
    id: id(),
    labId: labId(),
    patientNumber: integer("patient_number").notNull().default(sql`nextval('classic_patient_number')`),
    salutation: text("salutation").notNull().default("Mr"),
    name: text("name").notNull(),
    gender: text("gender").notNull(),
    ageRecordedAt: timestamp("age_recorded_at",{withTimezone:true}),
    ageDays: integer("age_days").notNull(),
    dob: text("dob"),
    phone: text("phone"),
    email: text("email"),
    address: text("address"),
    createdAt: time(),
  },
  (t) => [unique().on(t.labId, t.id)],
);
export const testCategories = pgTable(
  "test_categories",
  { id: id(), labId: labId(), name: text("name").notNull() },
  (t) => [unique().on(t.labId, t.name), unique().on(t.labId, t.id)],
);
export const tests = pgTable(
  "tests",
  {
    id: id(),
    labId: labId(),
    name: text("name").notNull(),
    code: text("code").notNull(),
    categoryId: uuid("category_id").references(() => testCategories.id),
    sampleType: text("sample_type").notNull(),
    notes: text("notes"),
    referenceSource: text("reference_source"),
    container: text("container"),
    method: text("method"),
    tatHours: integer("tat_hours").notNull().default(24),
    pricePaise: money("price_paise"),
    active: boolean("active").notNull().default(true),
  },
  (t) => [unique().on(t.labId, t.code), unique().on(t.labId, t.id)],
);
export const testParameters = pgTable(
  "test_parameters",
  {
    id: id(),
    labId: labId(),
    testId: uuid("test_id")
      .notNull()
      .references(() => tests.id),
    name: text("name").notNull(),
    unit: text("unit").notNull().default(""),
    method: text("method"),
    reportRange: text("report_range"),
    summaryTemplate: jsonb("summary_template").$type<import("../../lib/patient-summary").Template>(),
    validationEdited: boolean("validation_edited").notNull().default(false),
    possibleMin: numeric("possible_min"),
    possibleMax: numeric("possible_max"),
    options: jsonb("options").$type<string[]>().notNull().default([]),
    allowQualifiers: boolean("allow_qualifiers").notNull().default(false),
    decimals: integer("decimals").notNull().default(2),
    kind: text("kind").notNull().default("numeric"),
    position: integer("position").notNull().default(0),
    interpretation: text("interpretation"),
  },
  (t) => [unique().on(t.labId, t.id)],
);
export const parameterRanges = pgTable("parameter_ranges", {
  id: id(),
  labId: labId(),
  parameterId: uuid("parameter_id")
    .notNull()
    .references(() => testParameters.id),
  gender: text("gender").notNull().default("any"),
  ageMinDays: integer("age_min_days").notNull().default(0),
  ageMaxDays: integer("age_max_days").notNull().default(73000),
  low: text("low"),
  high: text("high"),
  critLow: text("crit_low"),
  critHigh: text("crit_high"),
  textNormal: text("text_normal"),
});
export const invoices = pgTable(
  "invoices",
  {
    id: id(),
    labId: labId(),
    patientId: uuid("patient_id")
      .notNull()
      .references(() => patients.id),
    doctorId: uuid("doctor_id").references(() => doctors.id),
    number: text("number").notNull(),
    visitNumber: integer("visit_number").notNull().default(sql`nextval('classic_visit_number')`),
    panelName: text("panel_name"),
    referringCentre: text("referring_centre"),
    idempotencyKey: text("idempotency_key").notNull(),
    reportBillingProcessed: boolean("report_billing_processed")
      .notNull()
      .default(false),
    billingModel: text("billing_model").notNull().default("report"),
    reportChargePaise: money("report_charge_paise"),
    pricingMonth: text("pricing_month"),
    reportNumber: integer("report_number"),
    subtotalPaise: money("subtotal_paise"),
    discountPaise: money("discount_paise"),
    totalPaise: money("total_paise"),
    paidPaise: money("paid_paise"),
    duePaise: money("due_paise"),
    status: text("status").notNull().default("paid"),
    createdAt: time(),
  },
  (t) => [
    unique().on(t.labId, t.idempotencyKey),
    unique().on(t.labId, t.number),
    unique().on(t.labId, t.id),
  ],
);
export const invoiceItems = pgTable(
  "invoice_items",
  {
    id: id(),
    labId: labId(),
    invoiceId: uuid("invoice_id")
      .notNull()
      .references(() => invoices.id),
    testId: uuid("test_id")
      .notNull()
      .references(() => tests.id),
    name: text("name").notNull(),
    sampleType: text("sample_type").notNull(),
    pricePaise: money("price_paise"),
    chargedPaise: money("charged_paise"),
    refunded: boolean("refunded").notNull().default(false),
    cancelled: boolean("cancelled").notNull().default(false),
  },
  (t) => [unique().on(t.labId, t.id)],
);
export const payments = pgTable("payments", {
  id: id(),
  labId: labId(),
  invoiceId: uuid("invoice_id")
    .notNull()
    .references(() => invoices.id),
  amountPaise: money("amount_paise"),
  mode: text("mode").notNull(),
  notes: text("notes"),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id),
  createdAt: time(),
});
export const cases = pgTable(
  "cases",
  {
    id: id(),
    labId: labId(),
    invoiceId: uuid("invoice_id")
      .notNull()
      .references(() => invoices.id)
      .unique(),
    patientId: uuid("patient_id")
      .notNull()
      .references(() => patients.id),
    stage: text("stage").notNull().default("sample_collection"),
    priority: text("priority").notNull().default("routine"),
    reviewNote: text("review_note"),
    patientSnapshot: jsonb("patient_snapshot")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
    createdAt: time(),
  },
  (t) => [unique().on(t.labId, t.id)],
);
export const samples = pgTable(
  "samples",
  {
    id: id(),
    labId: labId(),
    caseId: uuid("case_id")
      .notNull()
      .references(() => cases.id),
    sampleType: text("sample_type").notNull(),
    accession: text("accession"),
    status: text("status").notNull().default("pending"),
    homeCollection: boolean("home_collection").notNull().default(false),
    address: text("address"),
    receivedAt: timestamp("received_at", { withTimezone: true }),
    collectedAt: timestamp("collected_at", { withTimezone: true }),
    collectedBy: uuid("collected_by").references(() => users.id),
    createdAt: time(),
  },
  (t) => [unique().on(t.labId, t.caseId, t.sampleType)],
);
export const results = pgTable(
  "results",
  {
    id: id(),
    labId: labId(),
    caseId: uuid("case_id")
      .notNull()
      .references(() => cases.id),
    itemId: uuid("item_id")
      .notNull()
      .references(() => invoiceItems.id),
    parameterId: uuid("parameter_id")
      .notNull()
      .references(() => testParameters.id),
    overrideReason: text("override_reason"),
    parameterName: text("parameter_name").notNull(),
    unit: text("unit").notNull(),
    value: text("value").notNull(),
    flag: text("flag").notNull(),
    reference: text("reference").notNull(),
    createdAt: time(),
  },
  (t) => [unique().on(t.labId, t.itemId, t.parameterId)],
);
export const reports = pgTable(
  "reports",
  {
    id: id(),
    labId: labId(),
    caseId: uuid("case_id")
      .notNull()
      .references(() => cases.id),
    token: text("token").notNull().unique(),
    approvedBy: uuid("approved_by")
      .notNull()
      .references(() => users.id),
    approvedAt: timestamp("approved_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    pdfPath: text("pdf_path"),
    revoked: boolean("revoked").notNull().default(false),
    superseded: boolean("superseded").notNull().default(false),
    snapshot: jsonb("snapshot")
      .$type<Record<string, unknown>>()
      .notNull()
      .default({}),
  },
  (t) => [
    uniqueIndex("reports_current_case_unique")
      .on(t.caseId)
      .where(sql`NOT ${t.revoked} AND NOT ${t.superseded}`),
  ],
);
export const counters = pgTable(
  "counters",
  {
    labId: labId(),
    key: text("key").notNull(),
    value: integer("value").notNull(),
  },
  (t) => [primaryKey({ columns: [t.labId, t.key] })],
);
export const notifications = pgTable("notifications", {
  id: id(),
  labId: labId(),
  type: text("type").notNull(),
  message: text("message").notNull(),
  createdAt: time(),
});
export const enquiries = pgTable("enquiries", {
  status:text("status").notNull().default("new"),
  branches: integer("branches"),
  expectedReports: integer("expected_reports"),
  currentSoftware: text("current_software"),
  id: id(),
  name: text("name").notNull(),
  email: text("email").notNull(),
  phone: text("phone").notNull(),
  message: text("message").notNull(),
  labName: text("lab_name").notNull().default(""),
  city: text("city").notNull().default(""),
  preferredTime: text("preferred_time"),
  kind: text("kind").notNull().default("contact"),
  createdAt: time(),
});
export const pricingSlabs = pgTable("pricing_slabs", {
  name: text("name").notNull().default("Custom"),
  id: id(),
  labId: uuid("lab_id").references(() => labs.id),
  from: integer("from_report").notNull(),
  to: integer("to_report"),
  ratePaise: integer("rate_paise").notNull(),
});
export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  count: integer("count").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
});
export type User = typeof users.$inferSelect;
export type Lab = typeof labs.$inferSelect;
export type ParameterRange = typeof parameterRanges.$inferSelect;

export const trialClaims = pgTable("trial_claims", {
  labId: uuid("lab_id")
    .primaryKey()
    .references(() => labs.id),
  email: text("email").notNull().unique(),
  phone: text("phone").notNull().unique(),
  labKey: text("lab_key").notNull().unique(),
});
export const signupRequests = pgTable("signup_requests", {
  id: id(),
  name: text("name").notNull(),
  labName: text("lab_name").notNull(),
  city: text("city").notNull(),
  email: text("email").notNull(),
  phone: text("phone").notNull(),
  labKey: text("lab_key").notNull(),
  digest: text("digest").notNull(),
  expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  attempts: integer("attempts").notNull().default(0),
  consumed: boolean("consumed").notNull().default(false),
  createdAt: time(),
});
export const trialReminders = pgTable(
  "trial_reminders",
  {
    labId: labId(),
    kind: text("kind").notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.labId, t.kind] })],
);
