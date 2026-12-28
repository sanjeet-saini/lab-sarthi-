import {currentPatientAge} from "../../lib/patient-age";
import { emails } from "../email/templates";
import { sendMail } from "../auth/mailer";
import { maintainTrial } from "../trials";
import { and, eq, inArray } from "drizzle-orm";
import { normalizeIndianMobile } from "../../lib/phone";
import {
  auditLog,
  cases,
  counters,
  doctors,
  invoiceItems,
  invoices,
  labSettings,
  patients, notifications,
  payments,
  samples,
  tests,
  wallets,
} from "../db/schema";
import { withLab, type Tx } from "../db/tenant";
import { PublicError } from "../http-error";
import { chargeTests,ResellerFundingError } from "../wallet/wallet";
import { authorizeLab } from "./context";
import { nextInvoiceNumber } from "./numbering";

export type PatientInput = {
  id?: string;
  salutation: string;
  name: string;
  gender: "M" | "F" | "O";
  age?: { y: number; m: number; d: number } | string;
  dob?: string;
  phone?: string;
  email?: string;
  address?: string;
};
export type RegisterInput = {
  idempotencyKey: string;
  patient: PatientInput;
  doctorId?: string;
  panelName?: string;
  referringCentre?: string;
  testIds: string[];
  discount?: { type: "flat" | "pct"; value: bigint | number | string };
  payment: {
    mode: "cash" | "upi" | "card";
    receivedPaise: bigint;
    notes?: string;
  };
};
type PaymentInput = RegisterInput["payment"] & { idempotencyKey?: string };

function operationKey(value: string) {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]{8,100}$/.test(value))
    throw new PublicError("Invalid operation key");
  return value;
}
function text(value: string, label: string, max: number, required = false) {
  if (typeof value !== "string") throw new PublicError(`Invalid ${label}`);
  const normalized = value.trim();
  if ((required && !normalized) || normalized.length > max)
    throw new PublicError(`Check ${label}`);
  return normalized;
}
function nonnegative(value: bigint) {
  if (typeof value !== "bigint" || value < 0n)
    throw new PublicError("Enter a valid non-negative amount");
}
function validatePayment(input: PaymentInput) {
  if (!input || !["cash", "upi", "card"].includes(input.mode))
    throw new PublicError("Choose a valid payment mode");
  nonnegative(input.receivedPaise);
  if (input.notes && input.notes.length > 1000)
    throw new PublicError("Payment notes are too long");
}
export function patientAgeDays(input: PatientInput): number {
  const dob =
    input.dob ?? (typeof input.age === "string" ? input.age : undefined);
  if (dob) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dob))
      throw new PublicError("Enter a valid date of birth");
    const birth = new Date(`${dob}T00:00:00+05:30`);
    const dateParts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Kolkata",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(birth);
    const age = Math.floor((Date.now() - birth.getTime()) / 86_400_000);
    if (dateParts !== dob || !Number.isFinite(age) || age < 0 || age > 54800)
      throw new PublicError("Enter a valid date of birth");
    return age;
  }
  const age = input.age;
  if (
    !age ||
    typeof age === "string" ||
    ![age.y, age.m, age.d].every(Number.isSafeInteger) ||
    age.y < 0 ||
    age.y > 150 ||
    age.m < 0 ||
    age.m > 11 ||
    age.d < 0 ||
    age.d > (age.m===11?34:31)
  )
    throw new PublicError("Enter a valid age in years, months and days");
  return age.y * 365 + age.m * 30 + age.d;
}
function patientValues(input: PatientInput) {
  const name = text(input.name, "patient name", 200, true);
  if (!["M", "F", "O"].includes(input.gender))
    throw new PublicError("Choose a valid gender");
  if (
    ![
      "Mr",
      "Mrs",
      "Ms",
      "Baby",
      "Dr",
      "Master",
      "Miss",
      "Mx",
      "Other",
    ].includes(input.salutation)
  )
    throw new PublicError("Choose a valid salutation");
  const phone = input.phone ? normalizeIndianMobile(input.phone) : null;
  if (input.phone && !phone)
    throw new PublicError("Enter a valid Indian mobile number");
  const email = input.email
    ? text(input.email, "email", 254).toLowerCase()
    : null;
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    throw new PublicError("Enter a valid email");
  return {
    name,
    salutation: input.salutation,
    gender: input.gender,
    ageDays: patientAgeDays(input),
    dob: input.dob ?? (typeof input.age === "string" ? input.age : null),
    phone,
    email,
    address: input.address ? text(input.address, "address", 2000) : null,
  };
}
function discountValue(
  subtotal: bigint,
  discount?: RegisterInput["discount"],
): bigint {
  if (!discount) return 0n;
  if (discount.type === "flat") {
    if (typeof discount.value !== "bigint")
      throw new PublicError("Discount amount must use integer paise");
    nonnegative(discount.value);
    if (discount.value > subtotal)
      throw new PublicError("Discount cannot exceed the total");
    return discount.value;
  }
  if (
    discount.type !== "pct" ||
    !/^\d+(\.\d{1,2})?$/.test(String(discount.value))
  )
    throw new PublicError("Enter a valid percentage discount");
  const [whole, fraction = ""] = String(discount.value).split(".");
  const points = BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
  if (points > 10000n) throw new PublicError("Discount cannot exceed 100%");
  return (subtotal * points + 5000n) / 10000n;
}
async function selectedTests(tx: Tx, labId: string, ids: string[]) {
  if (
    !Array.isArray(ids) ||
    !ids.length ||
    ids.length > 100 ||
    ids.some((id) => typeof id !== "string" || !/^[a-f\d-]{36}$/i.test(id)) ||
    new Set(ids).size !== ids.length
  )
    throw new PublicError("Choose one or more distinct tests");
  const selected = await tx
    .select()
    .from(tests)
    .where(
      and(
        eq(tests.labId, labId),
        inArray(tests.id, ids),
        eq(tests.active, true),
      ),
    );
  if (selected.length !== ids.length)
    throw new PublicError("One or more tests are unavailable");
  return selected;
}
async function rememberOperation(tx: Tx, labId: string, key: string) {
  const created = await tx
    .insert(counters)
    .values({ labId, key, value: 1 })
    .onConflictDoNothing()
    .returning();
  return created.length > 0;
}
function summary(invoice: typeof invoices.$inferSelect, caseId: string) {
  return { invoiceId: invoice.id, caseId, invoiceNumber: invoice.number };
}

export async function registerCase(
  labId: string,
  input: RegisterInput,
  userId: string,
) {
  await maintainTrial(labId);
  operationKey(input.idempotencyKey);
  validatePayment(input.payment);
  const profile = patientValues(input.patient);
  return withLab(labId, async (tx) => {
    await authorizeLab(tx, labId, userId, "patients.register");
    // A lab already serializes financial writes on its wallet. Acquire it before
    // checking the bill key, including for free tests, to make retries atomic.
    const [wallet] = await tx
      .select({ id: wallets.id })
      .from(wallets)
      .where(
        and(
          eq(wallets.labId, labId),
          eq(wallets.ownerType, "lab"),
          eq(wallets.ownerId, labId),
        ),
      )
      .limit(1)
      .for("update");
    if (!wallet) throw new PublicError("Wallet is unavailable");
    const [existing] = await tx
      .select()
      .from(invoices)
      .where(
        and(
          eq(invoices.labId, labId),
          eq(invoices.idempotencyKey, input.idempotencyKey),
        ),
      )
      .limit(1);
    if (existing) {
      const [existingCase] = await tx
        .select()
        .from(cases)
        .where(eq(cases.invoiceId, existing.id))
        .limit(1);
      if (!existingCase)
        throw new Error("Registered invoice is missing its case");
      return summary(existing, existingCase.id);
    }
    const selected = await selectedTests(tx, labId, input.testIds);
    if (input.doctorId) {
      const [doctor] = await tx
        .select({ id: doctors.id })
        .from(doctors)
        .where(and(eq(doctors.labId, labId), eq(doctors.id, input.doctorId)))
        .limit(1);
      if (!doctor) throw new PublicError("Choose a doctor from this lab");
    }
    let patientId: string;
    if (input.patient.id) {
      const [patient] = await tx
        .select()
        .from(patients)
        .where(
          and(eq(patients.labId, labId), eq(patients.id, input.patient.id)),
        )
        .limit(1)
        .for("update");
      if (!patient) throw new PublicError("Patient not found");
      profile.ageDays=currentPatientAge(patient);
      profile.dob=patient.dob;
      patientId = patient.id;
    } else {
      const [patient] = await tx
        .insert(patients)
        .values({ labId, ...profile })
        .returning();
      patientId = patient.id;
    }
    const subtotalPaise = selected.reduce(
      (sum, test) => sum + test.pricePaise,
      0n,
    );
    const discountPaise = discountValue(subtotalPaise, input.discount);
    const totalPaise = subtotalPaise - discountPaise;
    if (input.payment.receivedPaise > totalPaise)
      throw new PublicError("Amount received cannot exceed the total");
    const duePaise = totalPaise - input.payment.receivedPaise;
    const number = await nextInvoiceNumber(tx, labId, new Date());
    const [invoice] = await tx
      .insert(invoices)
      .values({
        labId,
        patientId,
        doctorId: input.doctorId || null,
        panelName: text(input.panelName ?? "", "panel name", 160) || null,
        referringCentre: text(input.referringCentre ?? "", "referring centre", 160) || null,
        number,
        idempotencyKey: input.idempotencyKey,
        subtotalPaise,
        discountPaise,
        totalPaise,
        paidPaise: input.payment.receivedPaise,
        duePaise,
        status: duePaise > 0n ? "due" : "paid",
      })
      .returning();
    const billableCount = selected.filter(
      (test) => test.pricePaise > 0n,
    ).length;
    const { chargedPaise } = await chargeTests(
      tx,
      labId,
      invoice.id,
      billableCount,
      userId,
    );
    // New report charges belong to the invoice, preserving historical item charges.
    await tx.insert(invoiceItems).values(
      selected.map((test) => ({
        labId,
        invoiceId: invoice.id,
        testId: test.id,
        name: test.name,
        sampleType: test.sampleType,
        pricePaise: test.pricePaise,
        chargedPaise: 0n,
      })),
    );
    if (input.payment.receivedPaise > 0n)
      await tx
        .insert(payments)
        .values({
          labId,
          invoiceId: invoice.id,
          amountPaise: input.payment.receivedPaise,
          mode: input.payment.mode,
          notes: input.payment.notes,
          userId,
        });
    const [settings] = await tx
      .select()
      .from(labSettings)
      .where(eq(labSettings.labId, labId))
      .limit(1);
    const [caseRow] = await tx
      .insert(cases)
      .values({
        labId,
        invoiceId: invoice.id,
        patientId,
        patientSnapshot: { ...profile },
        stage:
          duePaise > 0n && settings?.requirePayment
            ? "payment_pending"
            : "sample_collection",
      })
      .returning();
    await tx
      .insert(samples)
      .values(
        [...new Set(selected.map((test) => test.sampleType))].map(
          (sampleType) => ({ labId, caseId: caseRow.id, sampleType }),
        ),
      );
    await tx
      .insert(auditLog)
      .values({
        labId,
        userId,
        action: "case.registered",
        entityId: caseRow.id,
        details: {
          invoiceId: invoice.id,
          testCount: selected.length,
          chargedPaise: String(chargedPaise),
        },
      });
    return summary(invoice, caseRow.id);
  }).catch(async error => {
    if(error instanceof ResellerFundingError) {
      await sendMail({
        to: error.recipient,
        content: emails.resellerUnfunded(error.lab, error.balancePaise, error.buyPaise),
      }).catch(async()=>{
        await withLab(labId,tx=>tx.insert(notifications).values({labId,type:"reseller_funding_notice_failed",message:"The reseller funding alert could not be delivered."}));
      });
    }
    throw error;
  });
}

export async function collectDue(
  labId: string,
  invoiceId: string,
  input: PaymentInput,
  userId: string,
) {
  validatePayment(input);
  if (input.receivedPaise === 0n)
    throw new PublicError("Enter an amount greater than zero");
  if (input.idempotencyKey) operationKey(input.idempotencyKey);
  return withLab(labId, async (tx) => {
    await authorizeLab(tx, labId, userId, "invoices.manage");
    const [invoice] = await tx
      .select()
      .from(invoices)
      .where(and(eq(invoices.id, invoiceId), eq(invoices.labId, labId)))
      .limit(1)
      .for("update");
    if (!invoice || invoice.status === "cancelled")
      throw new PublicError("This invoice cannot receive a payment");
    if (
      input.idempotencyKey &&
      !(await rememberOperation(
        tx,
        labId,
        `payment:${invoiceId}:${input.idempotencyKey}`,
      ))
    )
      return invoice;
    if (input.receivedPaise > invoice.duePaise)
      throw new PublicError("Amount received cannot exceed the due amount");
    const duePaise = invoice.duePaise - input.receivedPaise;
    const [updated] = await tx
      .update(invoices)
      .set({
        paidPaise: invoice.paidPaise + input.receivedPaise,
        duePaise,
        status: duePaise === 0n ? "paid" : "due",
      })
      .where(eq(invoices.id, invoiceId))
      .returning();
    await tx
      .insert(payments)
      .values({
        labId,
        invoiceId,
        amountPaise: input.receivedPaise,
        mode: input.mode,
        notes: input.notes,
        userId,
      });
    if (duePaise === 0n)
      await tx
        .update(cases)
        .set({ stage: "sample_collection" })
        .where(
          and(
            eq(cases.invoiceId, invoiceId),
            eq(cases.stage, "payment_pending"),
          ),
        );
    await tx
      .insert(auditLog)
      .values({
        labId,
        userId,
        action: "invoice.payment_received",
        entityId: invoiceId,
        details: { amountPaise: String(input.receivedPaise), mode: input.mode },
      });
    return updated;
  });
}

export async function addTestsToInvoice(
  labId: string,
  invoiceId: string,
  input: { testIds: string[]; idempotencyKey: string },
  userId: string,
) {
  operationKey(input.idempotencyKey);
  return withLab(labId, async (tx) => {
    await authorizeLab(tx, labId, userId, "invoices.manage");
    const [invoice] = await tx
      .select()
      .from(invoices)
      .where(and(eq(invoices.id, invoiceId), eq(invoices.labId, labId)))
      .limit(1)
      .for("update");
    if (!invoice || invoice.status === "cancelled")
      throw new PublicError("This invoice cannot be edited");
    const [caseRow] = await tx
      .select()
      .from(cases)
      .where(eq(cases.invoiceId, invoiceId))
      .limit(1);
    if (
      !caseRow ||
      ["pathologist_review", "report_ready", "delivered", "cancelled"].includes(
        caseRow.stage,
      )
    )
      throw new PublicError("This case cannot accept additional tests");
    if (
      !(await rememberOperation(
        tx,
        labId,
        `add:${invoiceId}:${input.idempotencyKey}`,
      ))
    )
      return summary(invoice, caseRow.id);
    const selected = await selectedTests(tx, labId, input.testIds);
    const existingItems = await tx
      .select()
      .from(invoiceItems)
      .where(
        and(
          eq(invoiceItems.invoiceId, invoiceId),
          eq(invoiceItems.cancelled, false),
        ),
      );
    if (
      selected.some((test) =>
        existingItems.some((item) => item.testId === test.id),
      )
    )
      throw new PublicError("This invoice already contains a selected test");
    const addedPaise = selected.reduce(
      (sum, test) => sum + test.pricePaise,
      0n,
    );
    const count = selected.filter((test) => test.pricePaise > 0n).length;
    const { chargedPaise } = await chargeTests(
      tx,
      labId,
      invoiceId,
      count,
      userId,
      `${invoiceId}:charge:add:${input.idempotencyKey}`,
    );

    await tx.insert(invoiceItems).values(
      selected.map((test) => ({
        labId,
        invoiceId,
        testId: test.id,
        name: test.name,
        sampleType: test.sampleType,
        pricePaise: test.pricePaise,
        chargedPaise: 0n,
      })),
    );
    const existingSamples = await tx
      .select()
      .from(samples)
      .where(eq(samples.caseId, caseRow.id));
    const missingTypes = [
      ...new Set(selected.map((test) => test.sampleType)),
    ].filter(
      (type) => !existingSamples.some((sample) => sample.sampleType === type),
    );
    if (missingTypes.length)
      await tx
        .insert(samples)
        .values(
          missingTypes.map((sampleType) => ({
            labId,
            caseId: caseRow.id,
            sampleType,
          })),
        );
    const [updated] = await tx
      .update(invoices)
      .set({
        subtotalPaise: invoice.subtotalPaise + addedPaise,
        totalPaise: invoice.totalPaise + addedPaise,
        duePaise: invoice.duePaise + addedPaise,
        status: invoice.duePaise + addedPaise > 0n ? "due" : "paid",
      })
      .where(eq(invoices.id, invoiceId))
      .returning();
    const [settings] = await tx
      .select()
      .from(labSettings)
      .where(eq(labSettings.labId, labId))
      .limit(1);
    const nextStage =
      settings?.requirePayment && updated.duePaise > 0n
        ? "payment_pending"
        : missingTypes.length
          ? "sample_collection"
          : caseRow.stage;
    await tx
      .update(cases)
      .set({ stage: nextStage })
      .where(eq(cases.id, caseRow.id));
    await tx
      .insert(auditLog)
      .values({
        labId,
        userId,
        action: "invoice.tests_added",
        entityId: invoiceId,
        details: {
          testIds: selected.map((test) => test.id),
          chargedPaise: String(chargedPaise),
        },
      });
    return summary(updated, caseRow.id);
  });
}
