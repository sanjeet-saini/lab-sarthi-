import { afterAll, beforeAll, expect, it } from "vitest";
import { createTestDatabase, type TestDatabase } from "../helpers/pglite";
import { withPlatform } from "../../src/server/db/tenant";
import { enquiries, users } from "../../src/server/db/schema";
import {
  setMailTransportForTests,
  type MailMessage,
} from "../../src/server/auth/mailer";
import { createEnquiry } from "../../src/server/marketing";
import { listPlatformData } from "../../src/server/platform/labs";
let db: TestDatabase;
const mail: MailMessage[] = [];
beforeAll(async () => {
  process.env.LEAD_NOTIFY_EMAIL = "leads@marketing.example";
  db = await createTestDatabase();
  setMailTransportForTests(async (m) => {
    mail.push(m);
  });
  await withPlatform((tx) =>
    tx.insert(users).values({
      email: "super@marketing.example",
      platformRole: "super_admin",
    }),
  );
});
afterAll(async () => {
  delete process.env.LEAD_NOTIFY_EMAIL;
  setMailTransportForTests(null);
  await db?.close();
});
it("stores an enquiry and notifies the configured recipient with normalized mobile", async () => {
  await createEnquiry(
    {
      name: "A laboratory",
      labName: "Example lab",
      city: "Mathura",
      email: "owner@example.in",
      phone: "9876543210",
      message: "Please show us the workspace.",
    },
    "192.0.2.1",
  );
  expect(mail[0].to).toBe("leads@marketing.example");
  expect(
    (await withPlatform((tx) => tx.select().from(enquiries)))[0].phone,
  ).toBe("+91 9876543210");
});
it("invalid mobile is rejected before storing or emailing", async () => {
  await expect(
    createEnquiry(
      {
        name: "Lab",
        labName: "Example lab",
        city: "Mathura",
        email: "a@example.in",
        phone: "123",
        message: "A demo please",
      },
      "192.0.2.2",
    ),
  ).rejects.toThrow();
  expect(mail).toHaveLength(1);
});
const validEnquiry = {
  name: "A lab owner",
  labName: "Enquiry laboratory",
  city: "Mathura",
  email: "demo-owner@example.in",
  phone: "+91 9876543210",
  message: "Please demonstrate the workflow.",
};
it("stores a custom pricing enquiry with normalized phone and its volume requirements", async () => {
  await createEnquiry(
    {
      ...validEnquiry,
      kind: "custom_pricing",
      branches: 3,
      expectedReports: 2500,
      currentSoftware: "None",
    },
    "192.0.2.70",
  );
  const lead = (await withPlatform((tx) => tx.select().from(enquiries))).find(
    (l) => l.kind === "custom_pricing",
  );
  expect(lead).toMatchObject({
    phone: "+91 9876543210",
    branches: 3,
    expectedReports: 2500,
    currentSoftware: "None",
  });
  await expect(
    createEnquiry(
      {
        ...validEnquiry,
        phone: "123",
        kind: "custom_pricing",
        branches: 1,
        expectedReports: 100,
        currentSoftware: "None",
      },
      "192.0.2.71",
    ),
  ).rejects.toThrow();
  await expect(
    createEnquiry(
      {
        ...validEnquiry,
        kind: "custom_pricing",
        branches: 0,
        expectedReports: 100,
        currentSoftware: "None",
      },
      "192.0.2.72",
    ),
  ).rejects.toThrow();
});
it("stores leads without sending mail when LEAD_NOTIFY_EMAIL is empty", async () => {
  const before = mail.length;
  process.env.LEAD_NOTIFY_EMAIL = "";
  try {
    await createEnquiry(
      { ...validEnquiry, email: "silent@example.in" },
      "192.0.2.73",
    );
    expect(mail).toHaveLength(before);
    expect(
      (await withPlatform((tx) => tx.select().from(enquiries))).some(
        (l) => l.email === "silent@example.in",
      ),
    ).toBe(true);
  } finally {
    process.env.LEAD_NOTIFY_EMAIL = "leads@marketing.example";
  }
});
it("stores the demo preference and exposes the lead to Super Admin", async () => {
  await createEnquiry(
    { ...validEnquiry, kind: "demo", preferredTime: "2026-12-01T14:30" },
    "192.0.2.3",
  );
  const root = (await withPlatform((tx) => tx.select().from(users)))[0];
  const data = await listPlatformData(root.id);
  expect(data.enquiries.find((lead) => lead.kind === "demo")).toMatchObject({
    labName: validEnquiry.labName,
    city: "Mathura",
    preferredTime: "2026-12-01T14:30",
  });
  expect(mail.at(-1)?.text).toContain("2026-12-01T14:30");
});
it("ignores a filled honeypot without storing or mailing", async () => {
  const before = mail.length;
  expect(
    await createEnquiry(
      { ...validEnquiry, website: "spam.example" },
      "192.0.2.4",
    ),
  ).toEqual({ received: true });
  expect(mail).toHaveLength(before);
});
it("validates lab, city and demo time on the server", async () => {
  await expect(
    createEnquiry({ ...validEnquiry, labName: "" }, "192.0.2.5"),
  ).rejects.toThrow();
  await expect(
    createEnquiry({ ...validEnquiry, city: "" }, "192.0.2.5"),
  ).rejects.toThrow();
  await expect(
    createEnquiry(
      { ...validEnquiry, kind: "demo", preferredTime: "2026-02-31T14:00" },
      "192.0.2.5",
    ),
  ).rejects.toThrow();
});
it("rate limits enquiry submissions shared across requests", async () => {
  for (let i = 0; i < 10; i++)
    await createEnquiry(
      { ...validEnquiry, email: "rate-limited@example.in" },
      "192.0.2.6",
    );
  await expect(
    createEnquiry(
      { ...validEnquiry, email: "rate-limited@example.in" },
      "192.0.2.6",
    ),
  ).rejects.toThrow(/Too many/);
});
