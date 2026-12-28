import { randomUUID, randomBytes, createHmac } from "node:crypto";
import { EventEmitter } from "node:events";
import { mkdir, writeFile, readFile, rm } from "node:fs/promises";
import { resolve } from "node:path";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { createTestDatabase, type TestDatabase } from "../helpers/pglite";
import { POST as notifyOwner } from "@/app/api/whatsapp/notify/route";
import {
  setMailTransportForTests,
  type MailMessage,
} from "@/server/auth/mailer";
import { withLab, withPlatform } from "@/server/db/tenant";
import {
  waAccounts,
  waJobs,
  labs,
  reports,
  cases,
  invoices,
  users,
  patients,
  doctors,
  notifications,
  platformSettings,
  wallets,
  walletLedger,
} from "@/server/db/schema";
import { enqueue, autoQueue, preview, waLog } from "@/server/whatsapp/reports";
import { seal, unseal } from "../../scripts/whatsapp/crypto.mjs";
import { createWorker, gapMs } from "../../scripts/whatsapp/engine.mjs";
import { GET, POST } from "@/app/api/whatsapp/meta/webhook/[labId]/route";
let db: TestDatabase;
const lab = randomUUID(),
  other = randomUUID(),
  c = randomUUID(),
  r = randomUUID(),
  u = randomUUID(),
  p = randomUUID(),
  i = randomUUID();
const root = resolve(".cache", "wa-test-" + randomUUID()),
  token = randomBytes(16).toString("base64url");
beforeAll(async () => {
  vi.stubEnv("WA_SESSION_KEY", randomBytes(32).toString("hex"));
  vi.stubEnv("APP_URL", "https://app.example.test");
  db = await createTestDatabase();
  const path = resolve(root, "reports", lab, r + ".pdf");
  await mkdir(resolve(root, "reports", lab), { recursive: true });
  await writeFile(path, "%PDF-1.7 dummy");
  await withPlatform(async (t) => {
    await t.insert(labs).values([
      { id: lab, name: "Example Lab" },
      { id: other, name: "Other Lab" },
    ]);
    await t.insert(users).values({
      id: u,
      labId: lab,
      labRole: "owner",
      email: "example@example.test",
    });
    await t.insert(patients).values({
      id: p,
      labId: lab,
      name: "Patient",
      ageDays: 1000,
      gender: "F",
      phone: "+91 9876543210",
    });
    await t.insert(invoices).values({
      id: i,
      labId: lab,
      patientId: p,
      number: "INV-01",
      idempotencyKey: randomUUID(),
    });
    await t.insert(cases).values({
      id: c,
      labId: lab,
      invoiceId: i,
      patientId: p,
      stage: "report_ready",
    });
    await t.insert(reports).values({
      id: r,
      labId: lab,
      caseId: c,
      token,
      approvedBy: u,
      pdfPath: path,
      snapshot: {
        lab: { name: "Example Lab" },
        patient: { name: "Patient" },
      },
    });
    await t.insert(waAccounts).values({
      labId: lab,
      wanted: true,
      notice: true,
      settings: { daily: 1, autoPatient: true },
    });
    await t.insert(wallets).values({
      labId: lab,
      ownerId: lab,
      ownerType: "lab",
      balancePaise: 120n,
    });
    await t
      .update(platformSettings)
      .set({ waFee: 20 })
      .where(eq(platformSettings.id, 1));
  });
});
afterAll(async () => {
  await db?.close();
  vi.unstubAllEnvs();
  await rm(root, { recursive: true, force: true });
});
it("isolates encrypted sessions, reports and queue rows by lab", async () => {
  const enc = seal(lab, "private");
  expect(enc).not.toContain("private");
  expect(unseal(lab, enc)).toBe("private");
  expect(() => unseal(other, enc)).toThrow();
  expect(await withLab(other, (t) => t.select().from(waAccounts))).toEqual([]);
  await expect(withLab(other, (t) => preview(t, other, c))).rejects.toThrow();
  expect(await withLab(other, (t) => waLog(t, other))).toEqual([]);
});
it("pairs, persists encrypted credentials, queues and sends once, records receipts and handles logout", async () => {
  const ev = new EventEmitter(),
    send = vi.fn(async () => ({ key: { id: "outgoing-id" } })),
    socket = {
      ev,
      user: { id: "919876543210:1@s.whatsapp.net", name: "Lab phone" },
      sendMessage: send,
      end: vi.fn(),
      logout: vi.fn(),
    };
  const fakeLib = {
    default: () => socket,
    BufferJSON: {},
    initAuthCreds: vi.fn(() => ({ marker: "private credential" })),
    DisconnectReason: { loggedOut: 401 },
  };
  const scoped = (fn: (tag: unknown) => unknown) =>
    db.pg.transaction(async (tr) => {
      await tr.query("select set_config('app.platform','on',true)");
      const tag = async (parts: TemplateStringsArray, ...args: unknown[]) =>
        (
          await tr.query(
            parts.reduce((s, v, n) => s + (n ? "$" + n : "") + v, ""),
            args,
          )
        ).rows;
      return fn(tag);
    });
  let worker = createWorker(scoped, fakeLib, {}, root);
  try {
    await worker.recover();
    await worker.reconcile();
    ev.emit("connection.update", { qr: "pairing-only" });
    const account = () =>
      withLab(lab, async (tx) => (await tx.select().from(waAccounts))[0]);
    await vi.waitFor(async () => {
      const a = await account();
      expect(a.status).toBe("pairing");
      expect(unseal(lab + ":qr", a.qr!)).toBe("pairing-only");
    });
    ev.emit("creds.update", {});
    await vi.waitFor(async () =>
      expect(
        await readFile(resolve(root, "whatsapp", lab, "session.enc"), "utf8"),
      ).not.toContain("private credential"),
    );
    worker.close();
    ev.removeAllListeners();
    worker = createWorker(scoped, fakeLib, {}, root);
    await worker.recover();
    await worker.reconcile();
    expect(fakeLib.initAuthCreds).toHaveBeenCalledTimes(1);
    ev.emit("connection.update", { connection: "open" });
    await vi.waitFor(async () =>
      expect((await account()).status).toBe("connected"),
    );
    await withLab(lab, async (t) => {
      await autoQueue(t, lab, c);
      await enqueue(t, lab, c, ["patient", "doctor"]);
    });
    let rows = await withLab(lab, (t) => waLog(t, lab, c));
    expect(rows).toHaveLength(2);
    expect(rows.find((x) => x.recipient === "doctor")?.status).toBe("failed");
    const job = await worker.claim();
    expect(job).toBeTruthy();
    await worker.dispatch(job);
    expect(send).toHaveBeenCalledWith(
      "919876543210@s.whatsapp.net",
      expect.objectContaining({
        document: Buffer.from("%PDF-1.7 dummy"),
        caption: expect.stringContaining("/r/" + token),
      }),
    );
    await withLab(lab, (t) =>
      t.insert(waJobs).values({
        labId: lab,
        recipient: "self",
        phone: "+91 9876543210",
        body: "Test",
      }),
    );
    await withLab(lab,t=>t.update(waAccounts).set({settings:{daily:2}}).where(eq(waAccounts.labId,lab)));
    expect(await worker.claim()).toBeUndefined();
    await withLab(lab,t=>t.update(waAccounts).set({settings:{daily:1}}).where(eq(waAccounts.labId,lab)));
    expect(gapMs()).toBeGreaterThanOrEqual(3000);
    await scoped(async (raw) => {
      const t = raw as (p: TemplateStringsArray) => Promise<unknown>;
      await t`update whatsapp_accounts set next_send=now()`;
    });
    expect(await worker.claim()).toBeUndefined();
    expect(
      (await withLab(lab, (t) => t.select().from(wallets)))[0].balancePaise,
    ).toBe(100n);
    expect(
      (await withLab(lab, (t) => t.select().from(walletLedger)))[0].amountPaise,
    ).toBe(-20n);
    for (const [status, expected] of [
      [3, "delivered"],
      [4, "read"],
    ] as const) {
      ev.emit("messages.update", [
        { key: { fromMe: true, id: "outgoing-id" }, update: { status } },
      ]);
      await vi.waitFor(async () => {
        rows = await withLab(lab, (t) => waLog(t, lab, c));
        expect(rows.find((x) => x.recipient === "patient")?.status).toBe(
          expected,
        );
      });
    }
    ev.emit("connection.update", {
      connection: "close",
      lastDisconnect: { error: { output: { statusCode: 401 } } },
    });
    await vi.waitFor(async () =>
      expect((await account()).status).toBe("logged_out"),
    );
    expect(
      await withLab(lab, (t) => t.select().from(notifications)),
    ).toHaveLength(1);
  } finally {
    worker.close();
  }
  const [notice] = await withLab(lab, (t) => t.select().from(notifications));
  const delivered: MailMessage[] = [];
  setMailTransportForTests(async (msg) => {
    delivered.push(msg);
  });
  try {
    const body = JSON.stringify({ id: notice.id }),
      signature = createHmac("sha256", process.env.WA_SESSION_KEY!)
        .update(body)
        .digest("hex");
    const notify = () =>
      notifyOwner(
        new Request("https://app.example.test/api/whatsapp/notify", {
          method: "POST",
          headers: { "x-wa-signature": signature },
          body,
        }),
      );
    expect((await notify()).status).toBe(200);
    await notify();
    expect(delivered).toHaveLength(1);
    expect(delivered[0].to).toBe("example@example.test");
    expect(delivered[0].text).toContain("/settings/whatsapp");
  } finally {
    setMailTransportForTests(null);
  }
});
it("queues one PDF per selected recipient for a referred case and deduplicates repeat sends",async()=>{
 const patient=randomUUID(),doctor=randomUUID(),owner=randomUUID(),invoice=randomUUID(),visit=randomUUID(),report=randomUUID();
 await withPlatform(async t=>{
   await t.insert(users).values({id:owner,labId:other,labRole:"owner",email:"referral@example.test"});
   await t.insert(patients).values({id:patient,labId:other,name:"Patient Two",ageDays:1000,gender:"F",phone:"+91 9876543221"});
   await t.insert(doctors).values({id:doctor,labId:other,name:"Referring Doctor",phone:"+91 9876543222"});
   await t.insert(invoices).values({id:invoice,labId:other,patientId:patient,doctorId:doctor,number:"REF-01",idempotencyKey:randomUUID()});
   await t.insert(cases).values({id:visit,labId:other,invoiceId:invoice,patientId:patient,stage:"report_ready"});
   await t.insert(reports).values({id:report,labId:other,caseId:visit,token:randomBytes(16).toString("base64url"),approvedBy:owner,pdfPath:resolve(root,"reports",other,report+".pdf")});
   await t.insert(waAccounts).values({labId:other,status:"connected"});
 });
 await withLab(other,async t=>{
   await autoQueue(t,other,visit);
   expect(await waLog(t,other,visit)).toEqual([]);
   await enqueue(t,other,visit,["patient","doctor"],undefined,true);
   await enqueue(t,other,visit,["patient","doctor"],undefined,true);
   const rows=await waLog(t,other,visit);
   expect(rows).toHaveLength(2);
   expect(rows).toEqual(expect.arrayContaining([
     expect.objectContaining({recipient:"patient",phone:"+91 9876543221",status:"pending",reportId:report}),
     expect.objectContaining({recipient:"doctor",phone:"+91 9876543222",status:"pending",reportId:report}),
   ]));
 });
});

it("accepts signed Meta receipts only for the matching account, phone and lab", async () => {
  const secret = randomUUID(),
    verify = randomUUID();
  await withLab(lab, async (t) => {
    await t
      .update(waAccounts)
      .set({
        meta: seal(
          lab + ":meta",
          JSON.stringify({ secret, verify, waba: "888", number: "999" }),
        ),
      })
      .where(eq(waAccounts.labId, lab));
    await t.insert(waJobs).values({
      labId: lab,
      recipient: "self",
      body: "Test",
      provider: "meta",
      messageId: "meta-id",
      status: "sent",
    });
  });
  const ctx = { params: Promise.resolve({ labId: lab }) },
    url = "https://app.example.test/hook";
  expect(
    await (
      await GET(
        new Request(
          url +
            "?hub.mode=subscribe&hub.challenge=abc&hub.verify_token=" +
            verify,
        ),
        ctx,
      )
    ).text(),
  ).toBe("abc");
  const body = JSON.stringify({
    entry: [
      {
        id: "888",
        changes: [
          {
            value: {
              metadata: { phone_number_id: "999" },
              statuses: [{ id: "meta-id", status: "read" }],
            },
          },
        ],
      },
    ],
  });
  const post = (signature: string) =>
    POST(
      new Request(url, {
        method: "POST",
        body,
        headers: { "x-hub-signature-256": signature },
      }),
      ctx,
    );
  expect((await post("wrong")).status).toBe(403);
  expect(
    (
      await post(
        "sha256=" + createHmac("sha256", secret).update(body).digest("hex"),
      )
    ).status,
  ).toBe(200);
  const [j] = await withLab(lab, (t) =>
    t.select().from(waJobs).where(eq(waJobs.messageId, "meta-id")),
  );
  expect(j.status).toBe("read");
});
