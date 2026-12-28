import {setMailTransportForTests, type MailMessage} from "@/server/auth/mailer";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { createTestDatabase, type TestDatabase } from "../helpers/pglite";
import {
  auditLog,
  cases,
  invoiceItems,
  invoices,
  labSettings,
  labs,
  patients, resellers,
  payments,
  samples,
  tests,
  users,
  walletLedger,
  wallets,
} from "../../src/server/db/schema";
import { withLab, withPlatform } from "../../src/server/db/tenant";
import {
  addTestsToInvoice,
  collectDue,
  registerCase,
} from "../../src/server/billing/register";
import { cancelInvoice } from "../../src/server/billing/cancel";
import { getEntryData } from "../../src/server/results/entry";
import { POST as billingPost } from "../../src/app/api/billing/route";
import { NextRequest } from "next/server";
import {
  createSession,
  setSessionCookieStoreForTests,
} from "../../src/server/auth/session";

describe("registration and billing", () => {
  let database: TestDatabase;
  beforeAll(async () => {
    database = await createTestDatabase();
  });
  afterAll(async () => {
    await database?.close();
  });

  async function fixture(balance = 10000n, requirePayment = false) {
    const labId = randomUUID(),
      userId = randomUUID();
    const cbcId = randomUUID(),
      lftId = randomUUID(),
      freeId = randomUUID();
    await withPlatform(async (tx) => {
      await tx
        .insert(labs)
        .values({
          id: labId,
          name: "Billing Lab",
          invoicePrefix: "DPL",
          perTestRatePaise: 500n,
        });
      await tx
        .insert(users)
        .values({
          id: userId,
          labId,
          labRole: "owner",
          name: "Lab owner",
          email: `${userId}@example.in`,
        });
      await tx
        .insert(wallets)
        .values({
          labId,
          ownerType: "lab",
          ownerId: labId,
          balancePaise: balance,
        });
      await tx.insert(labSettings).values({ labId, requirePayment });
      await tx.insert(tests).values([
        {
          id: cbcId,
          labId,
          name: "Complete blood count",
          code: "CBC",
          sampleType: "EDTA blood",
          pricePaise: 30000n,
        },
        {
          id: lftId,
          labId,
          name: "Liver function test",
          code: "LFT",
          sampleType: "Serum",
          pricePaise: 50000n,
        },
        {
          id: freeId,
          labId,
          name: "Free follow-up test",
          code: "FREE",
          sampleType: "Serum",
          pricePaise: 0n,
        },
      ]);
    });
    return { labId, userId, cbcId, lftId, freeId };
  }

  function input(testIds: string[], receivedPaise = 30000n) {
    return {
      idempotencyKey: randomUUID(),
      patient: {
        salutation: "Mr",
        name: "Hemant Kumar",
        gender: "M" as const,
        age: { y: 32, m: 0, d: 0 },
        phone: "98765 43210",
        address: "Mathura",
      },
      testIds,
      payment: { mode: "cash" as const, receivedPaise },
    };
  }

  async function state(labId: string) {
    return withLab(labId, async (tx) => ({
      invoices: await tx.select().from(invoices),
      cases: await tx.select().from(cases),
      patients: await tx.select().from(patients),
      items: await tx.select().from(invoiceItems),
      payments: await tx.select().from(payments),
      samples: await tx.select().from(samples),
      wallet: (await tx.select().from(wallets))[0],
      ledger: await tx.select().from(walletLedger),
      audit: await tx.select().from(auditLog),
    }));
  }

  it("register twice with same idempotencyKey creates one invoice and one debit", async () => {
    const f = await fixture();
    const registration = input([f.cbcId]);
    const [a, b] = await Promise.all([
      registerCase(f.labId, registration, f.userId),
      registerCase(f.labId, registration, f.userId),
    ]);
    expect(a).toEqual(b);
    const saved = await state(f.labId);
    expect(saved.invoices).toHaveLength(1);
    expect(saved.cases).toHaveLength(1);
    expect(saved.patients).toHaveLength(1);
    expect(saved.payments).toHaveLength(1);
    expect(saved.ledger.filter((row) => row.type === "debit")).toHaveLength(1);
    expect(saved.wallet.balancePaise).toBe(9900n);
    expect(saved.patients[0].phone).toBe("+91 9876543210");
    expect(saved.items[0].chargedPaise).toBe(0n);
    expect(saved.invoices[0].reportChargePaise).toBe(100n);
  });

  it("zero-price test is not charged, and distinct sample types create one sample each", async () => {
    const f = await fixture();
    await registerCase(
      f.labId,
      input([f.cbcId, f.lftId, f.freeId], 80000n),
      f.userId,
    );
    const saved = await state(f.labId);
    expect(saved.wallet.balancePaise).toBe(9900n);
    expect(saved.samples.map((row) => row.sampleType).sort()).toEqual([
      "EDTA blood",
      "Serum",
    ]);
    expect(
      saved.items.find((row) => row.testId === f.freeId)?.chargedPaise,
    ).toBe(0n);
    expect(saved.cases[0].stage).toBe("sample_collection");
  });

  it("emails the reseller after an unfunded report transaction rolls back",async()=>{
    const f=await fixture();
    const email=randomUUID()+"@example.test",deliveries:MailMessage[]=[];
    const labName = "North <Lab> & Co";
    const customerCode = await withPlatform(async tx=>{
      const [partner]=await tx.insert(resellers).values({name:"Billing reseller",email}).returning();
      const [lab] = await tx.update(labs).set({name:labName, resellerId:partner.id}).where(eq(labs.id,f.labId)).returning();
      await tx.insert(wallets).values({ownerId:partner.id,ownerType:"reseller"});
      return lab.customerCode;
    });
    setMailTransportForTests(async m=>{deliveries.push(m)});
    try{
      await expect(registerCase(f.labId,input([f.cbcId]),f.userId)).rejects.toMatchObject({status:409});
      expect(deliveries).toHaveLength(1);
      const [alert] = deliveries;
      expect(alert.to).toBe(email);
      expect(alert.subject).toBe("Your reseller wallet needs a top-up");
      expect(alert.text).toContain(labName + " (Customer ID: " + customerCode + ")");
      expect(alert.text).toContain("Current reseller balance: \u20b90.00");
      expect(alert.text).toContain("Buy rate needed for this report: \u20b91.00");
      expect(alert.html).toContain("North &lt;Lab&gt; &amp; Co");
      expect(alert.html).toMatch(/href="[^"]+\/admin\/wallets"[^>]*>Add credit</);
      const saved=await state(f.labId);
      expect(saved.invoices).toHaveLength(0);
      expect(saved.wallet.balancePaise).toBe(10000n);
    }finally{setMailTransportForTests(null);}
  });
  it("insufficient balance rolls back every registration row and payment", async () => {
    const f = await fixture(99n);
    await expect(
      registerCase(f.labId, input([f.cbcId]), f.userId),
    ).rejects.toThrow(/wallet|balance/i);
    const saved = await state(f.labId);
    expect(saved.invoices).toHaveLength(0);
    expect(saved.cases).toHaveLength(0);
    expect(saved.patients).toHaveLength(0);
    expect(saved.payments).toHaveLength(0);
    expect(saved.samples).toHaveLength(0);
    expect(saved.ledger).toHaveLength(0);
    expect(saved.wallet.balancePaise).toBe(99n);
  });

  it("cancel before collection refunds original charge only once after rate changes", async () => {
    const f = await fixture();
    const registration = await registerCase(
      f.labId,
      input([f.cbcId]),
      f.userId,
    );
    await withPlatform((tx) =>
      tx
        .update(labs)
        .set({ perTestRatePaise: 900n })
        .where(eq(labs.id, f.labId)),
    );
    await cancelInvoice(
      f.labId,
      registration.invoiceId,
      "Patient changed plans",
      f.userId,
    );
    await cancelInvoice(
      f.labId,
      registration.invoiceId,
      "Duplicate tap",
      f.userId,
    );
    const saved = await state(f.labId);
    expect(saved.wallet.balancePaise).toBe(10000n);
    expect(saved.ledger.filter((row) => row.type === "refund")).toHaveLength(1);
    expect(saved.items[0].refunded).toBe(true);
    expect(saved.invoices[0].status).toBe("cancelled");
    expect(saved.cases[0].stage).toBe("cancelled");
  });

  it("cancel after collection retains charge and logs no refund: sample collected", async () => {
    const f = await fixture();
    const registration = await registerCase(
      f.labId,
      input([f.cbcId]),
      f.userId,
    );
    await withLab(f.labId, (tx) =>
      tx
        .update(samples)
        .set({
          status: "collected",
          collectedAt: new Date(),
          collectedBy: f.userId,
        }),
    );
    await cancelInvoice(
      f.labId,
      registration.invoiceId,
      "Patient requested cancellation",
      f.userId,
    );
    await cancelInvoice(
      f.labId,
      registration.invoiceId,
      "Duplicate cancellation",
      f.userId,
    );
    const saved = await state(f.labId);
    expect(saved.wallet.balancePaise).toBe(9900n);
    expect(saved.ledger.filter((row) => row.type === "refund")).toHaveLength(0);
    expect(
      saved.ledger.filter(
        (row) => row.reason === "no refund: sample collected",
      ),
    ).toHaveLength(1);
  });

  it("any collected sample retains the whole report charge", async () => {
    const f = await fixture();
    const registration = await registerCase(
      f.labId,
      input([f.cbcId, f.lftId], 80000n),
      f.userId,
    );
    await withLab(f.labId, (tx) =>
      tx
        .update(samples)
        .set({
          status: "collected",
          collectedAt: new Date(),
          collectedBy: f.userId,
        })
        .where(eq(samples.sampleType, "EDTA blood")),
    );
    await cancelInvoice(
      f.labId,
      registration.invoiceId,
      "Cancel remaining tests",
      f.userId,
    );
    expect((await state(f.labId)).wallet.balancePaise).toBe(9900n);
  });

  it("payment-gated cases stay pending until due is collected", async () => {
    const f = await fixture(10000n, true);
    const registration = await registerCase(
      f.labId,
      input([f.cbcId], 10000n),
      f.userId,
    );
    let saved = await state(f.labId);
    expect(saved.cases[0].stage).toBe("payment_pending");
    expect(saved.invoices[0]).toMatchObject({
      totalPaise: 30000n,
      paidPaise: 10000n,
      duePaise: 20000n,
    });
    await collectDue(
      f.labId,
      registration.invoiceId,
      { mode: "upi", receivedPaise: 20000n, idempotencyKey: randomUUID() },
      f.userId,
    );
    saved = await state(f.labId);
    expect(saved.invoices[0]).toMatchObject({
      paidPaise: 30000n,
      duePaise: 0n,
      status: "paid",
    });
    expect(saved.cases[0].stage).toBe("sample_collection");
    expect(saved.payments).toHaveLength(2);
  });

  it("adding tests keeps one report charge and creates only missing sample types", async () => {
    const f = await fixture();
    const registration = await registerCase(
      f.labId,
      input([f.cbcId]),
      f.userId,
    );
    const addition = {
      testIds: [f.lftId, f.freeId],
      idempotencyKey: randomUUID(),
    };
    await addTestsToInvoice(
      f.labId,
      registration.invoiceId,
      addition,
      f.userId,
    );
    await addTestsToInvoice(
      f.labId,
      registration.invoiceId,
      addition,
      f.userId,
    );
    const saved = await state(f.labId);
    expect(saved.items).toHaveLength(3);
    expect(saved.samples).toHaveLength(2);
    expect(saved.wallet.balancePaise).toBe(9900n);
    expect(saved.invoices[0]).toMatchObject({
      totalPaise: 80000n,
      paidPaise: 30000n,
      duePaise: 50000n,
    });
  });

  it("server rejects invalid mobile, invalid age and overpayment without writes", async () => {
    const f = await fixture();
    const registration = input([f.cbcId]);
    await expect(
      registerCase(
        f.labId,
        {
          ...registration,
          patient: { ...registration.patient, phone: "5876543210" },
        },
        f.userId,
      ),
    ).rejects.toThrow();
    await expect(
      registerCase(
        f.labId,
        {
          ...registration,
          patient: { ...registration.patient, age: { y: -1, m: 0, d: 0 } },
        },
        f.userId,
      ),
    ).rejects.toThrow();
    await expect(
      registerCase(f.labId, input([f.cbcId], 30001n), f.userId),
    ).rejects.toThrow();
    expect((await state(f.labId)).invoices).toHaveLength(0);
  });

  it("cannot register with another lab test or another lab owner", async () => {
    const a = await fixture();
    const b = await fixture();
    await expect(
      registerCase(a.labId, input([b.cbcId]), a.userId),
    ).rejects.toThrow();
    await expect(
      registerCase(a.labId, input([a.cbcId]), b.userId),
    ).rejects.toThrow();
    expect((await state(a.labId)).invoices).toHaveLength(0);
  });

  it("returning patient visits preserve their own demographics without changing the patient master", async () => {
    const f = await fixture();
    const firstInput = input([f.cbcId]);
    const first = await registerCase(f.labId, firstInput, f.userId);
    const [patient] = await withLab(f.labId, (tx) =>
      tx.select().from(patients),
    );
    await withLab(f.labId,tx=>tx.update(patients).set({ageRecordedAt:new Date(Date.now()-7*86400000)}).where(eq(patients.id,patient.id)));
    const second = await registerCase(
      f.labId,
      {
        ...input([f.cbcId]),
        patient: {
          ...firstInput.patient,
          id: patient.id,
          age: { y: 40, m: 0, d: 0 },
          name: "Hemant New Visit",
        },
      },
      f.userId,
    );
    const master = (
      await withLab(f.labId, (tx) => tx.select().from(patients))
    )[0];
    expect(master.name).toBe("Hemant Kumar");
    expect(master.ageDays).toBe(32 * 365);
    expect(
      (await getEntryData(f.labId, first.caseId, f.userId)).patient,
    ).toMatchObject({ name: "Hemant Kumar", ageDays: 32 * 365 });
    expect(
      (await getEntryData(f.labId, second.caseId, f.userId)).patient,
    ).toMatchObject({ name: "Hemant New Visit", ageDays: 32 * 365 + 7 });
  });

  it("accepts the Mx salutation and 31-day age offered by the registration fields", async () => {
    const f = await fixture();
    const registration = input([f.cbcId]);
    const saved = await registerCase(
      f.labId,
      {
        ...registration,
        patient: {
          ...registration.patient,
          salutation: "Mx",
          gender: "O",
          age: { y: 0, m: 0, d: 31 },
        },
      },
      f.userId,
    );
    expect(
      (await getEntryData(f.labId, saved.caseId, f.userId)).patient,
    ).toMatchObject({ salutation: "Mx", gender: "O", ageDays: 31 });
  });

  it("billing API preserves payment reference notes from registration", async () => {
    const f = await fixture();
    const previousSecret = process.env.SESSION_SECRET,
      previousUrl = process.env.APP_URL;
    process.env.SESSION_SECRET =
      "test-only-billing-api-session-secret-at-least-thirty-two-characters";
    process.env.APP_URL = "https://app.labsarthi.in";
    const token = await createSession(f.userId);
    setSessionCookieStoreForTests({
      get: () => token,
      set: () => {},
      delete: () => {},
    });
    try {
      const registration = input([f.cbcId]);
      const response = await billingPost(
        new NextRequest("https://app.labsarthi.in/api/billing", {
          method: "POST",
          headers: {
            origin: "https://app.labsarthi.in",
            "content-type": "application/json",
          },
          body: JSON.stringify({
            action: "register",
            idempotencyKey: registration.idempotencyKey,
            patient: registration.patient,
            testIds: registration.testIds,
            payment: {
              mode: "cash",
              received: "300",
              notes: "UPI reference 1234567890",
            },
          }),
        }),
      );
      expect(response.status).toBe(200);
      expect((await state(f.labId)).payments[0].notes).toBe(
        "UPI reference 1234567890",
      );
    } finally {
      setSessionCookieStoreForTests(null);
      if (previousSecret === undefined) delete process.env.SESSION_SECRET;
      else process.env.SESSION_SECRET = previousSecret;
      if (previousUrl === undefined) delete process.env.APP_URL;
      else process.env.APP_URL = previousUrl;
    }
  });
});
