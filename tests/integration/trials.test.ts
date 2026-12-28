import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";
import { createTestDatabase, type TestDatabase } from "../helpers/pglite";
import { withLab, withPlatform } from "../../src/server/db/tenant";
import {
  auditLog,
  cases,
  enquiries,
  invoices,
  labs,
  patients,
  reports,
  signupRequests,
  tests,
  trialClaims,
  trialReminders,
  users,
  walletLedger,
  wallets,
} from "../../src/server/db/schema";
import {
  extendTrial,
  maintainTrial,
  requestTrial,
  runTrialMaintenance,
  verifyTrial,
} from "../../src/server/trials";
import {
  setMailTransportForTests,
  type MailMessage,
} from "../../src/server/auth/mailer";
import { registerCase } from "../../src/server/billing/register";
import { topUp } from "../../src/server/wallet/wallet";
import { createSession, resolveSession } from "../../src/server/auth/session";
import { readVerify } from "../../src/server/report/public";
import { cancelInvoice } from "../../src/server/billing/cancel";
let db: TestDatabase, root: string;
const mail: MailMessage[] = [];
let serial = 0;
beforeAll(async () => {
  process.env.SESSION_SECRET =
    "trial-test-secret-at-least-thirty-two-characters";
  db = await createTestDatabase();
  setMailTransportForTests(async (m) => {
    mail.push(m);
  });
  root = randomUUID();
  await withPlatform((tx) =>
    tx.insert(users).values({
      id: root,
      email: "root@trial.example",
      platformRole: "super_admin",
    }),
  );
});
afterAll(async () => {
  vi.useRealTimers();
  setMailTransportForTests(null);
  await db?.close();
});
function details() {
  serial++;
  return {
    name: "Trial owner",
    labName: "Trial lab " + serial,
    city: "New Delhi",
    email: `trial${serial}@example.in`,
    phone: `98${String(serial).padStart(8, "0")}`,
    acceptTerms: true,
  };
}
async function signup(input = details()) {
  const start = await requestTrial(input, "198.51.100." + serial);
  const code = mail.at(-1)!.text.match(/code is (\d{6})/)![1];
  return verifyTrial(start.requestId, code, "198.51.100." + serial);
}
it("creates no lab before verification; a verified signup creates seven-day trial, marked credit and a lead", async () => {
  const input = details(),
    now = Date.now();
  const request = await requestTrial(input, "198.51.100.10");
  expect(
    await withPlatform((tx) => tx.select().from(trialClaims)),
  ).toHaveLength(0);
  await expect(
    verifyTrial(request.requestId, "9999999", "198.51.100.10"),
  ).rejects.toThrow(/code/);
  const code = mail.at(-1)!.text.match(/code is (\d{6})/)![1];
  const result = await verifyTrial(request.requestId, code, "198.51.100.10");
  expect(mail).toContainEqual(expect.objectContaining({
    to: result.user.email, subject: "Welcome to your Lab Sarthi trial", html: expect.stringContaining(result.lab.name),
  }));
  expect(result.lab.status).toBe("trial");
  expect(result.lab.trialEndsAt!.getTime() - now).toBeGreaterThanOrEqual(
    7 * 86400000,
  );
  expect(result.lab.trialEndsAt!.getTime() - now).toBeLessThan(
    7 * 86400000 + 15000,
  );
  const data = await withLab(result.lab.id, async (tx) => ({
    wallet: (await tx.select().from(wallets))[0],
    entries: await tx.select().from(walletLedger),
  }));
  expect(data.wallet.balancePaise).toBe(10000n);
  expect(data.wallet.trialCreditRemainingPaise).toBe(10000n);
  expect(data.entries[0]).toMatchObject({
    type: "trial_credit",
    amountPaise: 10000n,
    trialAmountPaise: 10000n,
  });
  expect(result.lead.kind).toBe("trial_signup");
  expect(result.user.passwordHash).toBeNull();
  await expect(
    verifyTrial(request.requestId, code, "198.51.100.10"),
  ).rejects.toThrow();
});
it("rejects repeat trials for email, normalized mobile, and normalized lab name plus city", async () => {
  const input = details();
  await signup(input);
  for (const change of [
    {
      email: input.email.toUpperCase(),
      phone: "9876543299",
      labName: "Other lab",
    },
    {
      email: "another@example.in",
      phone: "+91 " + input.phone,
      labName: "Other lab",
    },
    {
      email: "third@example.in",
      phone: "9876543298",
      labName: "  " + input.labName.toUpperCase() + "  ",
      city: "new delhi",
    },
  ])
    await expect(
      requestTrial({ ...input, ...change }, "198.51.100.20"),
    ).rejects.toThrow(/already exists/);
});
it("validates mobile and Terms and ignores a honeypot without creating a request", async () => {
  await expect(
    requestTrial({ ...details(), phone: "123" }, "198.51.100.30"),
  ).rejects.toThrow();
  await expect(
    requestTrial({ ...details(), acceptTerms: false }, "198.51.100.30"),
  ).rejects.toThrow();
  const before = await withPlatform((tx) => tx.select().from(signupRequests));
  await requestTrial({ website: "spam" }, "198.51.100.30");
  expect(
    await withPlatform((tx) => tx.select().from(signupRequests)),
  ).toHaveLength(before.length);
});
it("day eight lapses only unused credit, blocks new cases, and preserves staff and patient report access", async () => {
  const { lab, user } = await signup();
  const token = await createSession(user.id);
  const patientId = randomUUID(),
    invoiceId = randomUUID(),
    caseId = randomUUID(),
    reportToken = Buffer.from(
      randomUUID().replaceAll("-", "").slice(0, 16),
    ).toString("base64url");
  await withLab(lab.id, async (tx) => {
    await tx.insert(patients).values({
      id: patientId,
      labId: lab.id,
      name: "Existing patient",
      gender: "M",
      ageDays: 10000,
    });
    await tx.insert(invoices).values({
      id: invoiceId,
      labId: lab.id,
      patientId,
      number: "Existing report",
      idempotencyKey: randomUUID(),
    });
    await tx.insert(cases).values({
      id: caseId,
      labId: lab.id,
      patientId,
      invoiceId,
      stage: "report_ready",
    });
    await tx.insert(reports).values({
      labId: lab.id,
      caseId,
      token: reportToken,
      approvedBy: user.id,
      pdfPath: "existing.pdf",
      snapshot: {
        lab: { name: lab.name },
        patient: { name: "Existing patient", ageDays: 10000, gender: "M" },
        tests: [],
        invoice: { number: "Existing report" },
      },
    });
  });
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(lab.trialEndsAt!.getTime() + 86400000));
  try {
    const session = await resolveSession(token);
    expect(session?.lab?.status).toBe("trial_expired");
    await expect(
      registerCase(
        lab.id,
        {
          idempotencyKey: randomUUID(),
          patient: {
            name: "New",
            salutation: "Mr",
            gender: "M",
            age: { y: 30, m: 0, d: 0 },
          },
          testIds: [randomUUID()],
          payment: { mode: "cash", receivedPaise: 0n },
        },
        user.id,
      ),
    ).rejects.toThrow(
      "Your trial has ended. Recharge your wallet to continue.",
    );
    expect((await readVerify(reportToken))?.status).toBe("Genuine");
    await maintainTrial(lab.id);
    const rows = await withLab(lab.id, (tx) => tx.select().from(walletLedger));
    expect(rows.filter((r) => r.type === "trial_credit_expired")).toHaveLength(
      1,
    );
    expect(
      (await withLab(lab.id, (tx) => tx.select().from(wallets)))[0]
        .balancePaise,
    ).toBe(0n);
  } finally {
    vi.useRealTimers();
  }
});
it("a paid top-up converts immediately; only unused trial credit lapses at its deadline", async () => {
  const { lab } = await signup();
  await withPlatform((tx) =>
    topUp(tx, "lab", lab.id, 10000n, {
      userId: root,
      gstPaise: 1800n,
      reason: "Paid top-up",
    }),
  );
  expect(
    (
      await withPlatform((tx) =>
        tx.select().from(labs).where(eq(labs.id, lab.id)),
      )
    )[0].status,
  ).toBe("active");
  const before = (await withLab(lab.id, (tx) => tx.select().from(wallets)))[0];
  expect(before.balancePaise).toBe(20000n);
  expect(before.trialCreditRemainingPaise).toBe(10000n);
  await runTrialMaintenance(new Date(lab.trialEndsAt!.getTime() + 86400000));
  const [wallet] = await withLab(lab.id, (tx) => tx.select().from(wallets));
  expect(wallet.balancePaise).toBe(10000n);
  expect(
    (
      await withPlatform((tx) =>
        tx.select().from(labs).where(eq(labs.id, lab.id)),
      )
    )[0].status,
  ).toBe("active");
  expect(wallet.trialCreditRemainingPaise).toBe(0n);
});
it.each([false, true])(
  "refunds restore trial credit before expiry and lapse refunded trial money after expiry; paid=%s",
  async (paid) => {
    const { lab, user } = await signup();
    const [test] = await withLab(lab.id, (tx) =>
      tx.select().from(tests).limit(1),
    );
    await withLab(lab.id, (tx) =>
      tx.update(tests).set({ pricePaise: 10000n }).where(eq(tests.id, test.id)),
    );
    async function bill() {
      return registerCase(
        lab.id,
        {
          idempotencyKey: randomUUID(),
          patient: {
            name: "Trial patient",
            salutation: "Mr",
            gender: "M",
            age: { y: 30, m: 0, d: 0 },
          },
          testIds: [test.id],
          payment: { mode: "cash", receivedPaise: 0n },
        },
        user.id,
      );
    }
    const first = await bill();
    expect(
      (await withLab(lab.id, (tx) => tx.select().from(wallets)))[0]
        .trialCreditRemainingPaise,
    ).toBe(9900n);
    await cancelInvoice(lab.id, first.invoiceId, "Before collection", user.id);
    expect(
      (await withLab(lab.id, (tx) => tx.select().from(wallets)))[0]
        .trialCreditRemainingPaise,
    ).toBe(10000n);
    const second = await bill();
    if (paid)
      await withPlatform((tx) =>
        topUp(tx, "lab", lab.id, 10000n, {
          userId: root,
          gstPaise: 1800n,
          reason: "Paid before expiry",
        }),
      );
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(lab.trialEndsAt!.getTime() + 1));
    try {
      await maintainTrial(lab.id);
      await cancelInvoice(
        lab.id,
        second.invoiceId,
        "After trial expiry, before collection",
        user.id,
      );
      const [wallet] = await withLab(lab.id, (tx) => tx.select().from(wallets));
      expect(wallet.balancePaise).toBe(paid ? 10000n : 0n);
      expect(wallet.trialCreditRemainingPaise).toBe(0n);
      const rows = await withLab(lab.id, (tx) =>
        tx.select().from(walletLedger),
      );
      expect(
        rows
          .filter((r) => r.type === "refund")
          .every((r) => r.trialAmountPaise === 100n),
      ).toBe(true);
      expect(
        rows
          .filter((r) => r.type === "trial_credit_expired")
          .map((r) => r.amountPaise)
          .sort(),
      ).toEqual([-9900n, -100n].sort());
    } finally {
      vi.useRealTimers();
    }
  },
);
it("a paid top-up after expiry activates the lab without reviving unused trial credit", async () => {
  const { lab } = await signup();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(lab.trialEndsAt!.getTime() + 1));
  try {
    await withPlatform((tx) =>
      topUp(tx, "lab", lab.id, 5000n, {
        userId: root,
        gstPaise: 900n,
        reason: "Paid after expiry",
      }),
    );
    const [wallet] = await withLab(lab.id, (tx) => tx.select().from(wallets));
    expect(wallet.balancePaise).toBe(5000n);
    expect(
      (
        await withPlatform((tx) =>
          tx.select().from(labs).where(eq(labs.id, lab.id)),
        )
      )[0].status,
    ).toBe("active");
  } finally {
    vi.useRealTimers();
  }
});
it("Super Admin extends a trial with audit history and an owner cannot", async () => {
  const { lab, user } = await signup();
  await expect(extendTrial(user.id, lab.id, 3)).rejects.toThrow();
  const result = await extendTrial(root, lab.id, 3);
  expect(result.trialEndsAt.getTime()).toBe(
    lab.trialEndsAt!.getTime() + 3 * 86400000,
  );
  expect(
    (await withLab(lab.id, (tx) => tx.select().from(auditLog))).some(
      (a) => a.action === "trial.extended" && a.details.days === 3,
    ),
  ).toBe(true);
});
it("day-five and expiry reminders each send exactly once across repeated and concurrent job calls", async () => {
  const { lab, user } = await signup();
  const start = lab.trialStartedAt!.getTime();
  await runTrialMaintenance(new Date(start + 5 * 86400000));
  await runTrialMaintenance(new Date(start + 5 * 86400000));
  await Promise.all([
    runTrialMaintenance(new Date(start + 7 * 86400000)),
    runTrialMaintenance(new Date(start + 7 * 86400000)),
  ]);
  const own = mail.filter(
    (m) => m.to === user.email && m.subject.includes("trial has"),
  );
  expect(own).toHaveLength(2);
  expect(
    await withPlatform((tx) =>
      tx.select().from(trialReminders).where(eq(trialReminders.labId, lab.id)),
    ),
  ).toHaveLength(2);
});
