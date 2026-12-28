import { NextRequest } from "next/server";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { POST } from "../../src/app/api/admin/route";
import { setMailTransportForTests } from "../../src/server/auth/mailer";
import { invitations, labs, resellers, users } from "../../src/server/db/schema";
import { withPlatform } from "../../src/server/db/tenant";
import { listPlatformData } from "../../src/server/platform/labs";
import { createTestDatabase, type TestDatabase } from "../helpers/pglite";

const rootId = "30000000-0000-4000-8000-000000000001";
let actorId = rootId;
let adminId: string;
let sellerId: string;
let resellerA: string;
let resellerB: string;
let ownLab: string;
let foreignLab: string;
let foreignOwner: string;
vi.mock("../../src/server/auth/session", async (importOriginal) => ({
  ...await importOriginal<typeof import("../../src/server/auth/session")>(),
  requirePlatform: async () => ({ user: { id: actorId } }),
}));

let database: TestDatabase;
let labUserIds: string[];
const mail = vi.fn(async () => {});
beforeAll(async () => {
  database = await createTestDatabase();
  setMailTransportForTests(mail);
  await withPlatform(async (tx) => {
    const [reseller] = await tx.insert(resellers).values({
      name: "Reseller", email: "reseller@example.test", costPaise: 200n, defaultRatePaise: 600n,
    }).returning();
    const [other] = await tx.insert(resellers).values({
      name: "Other", email: "other@example.test", costPaise: 200n, defaultRatePaise: 600n,
    }).returning();
    resellerA = reseller.id;
    resellerB = other.id;
    const [lab, foreign] = await tx.insert(labs).values([
      { name: "Doctor Path Lab", resellerId: resellerA },
      { name: "Other Lab", resellerId: resellerB },
      { name: "Direct Lab" },
    ]).returning();
    ownLab = lab.id;
    foreignLab = foreign.id;
    const [, admin, seller] = await tx.insert(users).values([
      { id: rootId, email: "root@example.test", platformRole: "super_admin" },
      { email: "admin@example.test", platformRole: "admin" },
      { email: reseller.email, platformRole: "reseller", resellerId: reseller.id },
    ]).returning();
    adminId = admin.id;
    sellerId = seller.id;
    const members = await tx.insert(users).values([
      { email: "owner@example.test", labRole: "owner", labId: lab.id },
      { email: "other-owner@example.test", labRole: "owner", labId: foreign.id },
    ]).returning({ id: users.id });
    labUserIds = members.map((member) => member.id);
    foreignOwner = members[1].id;
  });
});

afterAll(async () => {
  setMailTransportForTests(null);
  await database?.close();
});

it("lists exactly the three platform accounts", async () => {
  const data = await listPlatformData(rootId, "users");
  expect(data.users.map((user) => user.email).sort()).toEqual([
    "admin@example.test", "reseller@example.test", "root@example.test",
  ]);
});

function resendInvite(id?: string, action = "resend-invite", labId?: string) {
  const origin = new URL(process.env.APP_URL || "http://localhost").origin;
  return POST(
    new NextRequest(origin + "/api/admin", {
      method: "POST",
      headers: { origin, "content-type": "application/json" },
      body: JSON.stringify({ action, id, labId }),
    }),
  );
}

it("rejects invitation resends to both lab accounts before issuing or emailing a token", async () => {
  for (const id of labUserIds) {
    const response = await resendInvite(id);
    expect(response.status).toBe(404);
  }
  expect(await withPlatform((tx) => tx.select().from(invitations))).toHaveLength(0);
  expect(mail).not.toHaveBeenCalled();
});

it("filters reseller and direct labs on the server and enforces reseller visibility", async () => {
  for (const [filter, name] of [[resellerA, "Doctor Path Lab"], [resellerB, "Other Lab"], ["direct", "Direct Lab"]]) {
    expect((await listPlatformData(adminId, "labs", filter)).labs.map((row) => row.name)).toEqual([name]);
  }
  expect((await listPlatformData(sellerId, "labs")).labs.map((row) => row.id)).toEqual([ownLab]);
  await expect(listPlatformData(sellerId, "labs", resellerB)).rejects.toMatchObject({ status: 404 });
});

it("resends lab invitations only within the actor's managed labs", async () => {
  vi.stubEnv("SESSION_SECRET", "platform-user-tests-only-session-secret");
  try {
    for (const actor of [rootId, adminId, sellerId]) {
      actorId = actor;
      expect((await resendInvite(undefined, "resend-lab-invite", ownLab)).status).toBe(200);
      expect(mail).toHaveBeenLastCalledWith(expect.objectContaining({ to: "owner@example.test" }));
    }
    mail.mockClear();
    expect((await resendInvite(foreignOwner, "resend-lab-invite")).status).toBe(404);
    expect((await resendInvite(undefined, "resend-lab-invite", foreignLab)).status).toBe(404);
    actorId = rootId;
    expect((await resendInvite(rootId, "resend-lab-invite")).status).toBe(404);
    expect(mail).not.toHaveBeenCalled();
  } finally {
    actorId = rootId;
    vi.unstubAllEnvs();
  }
});

it("still resends invitations to a platform account", async () => {
  vi.stubEnv("SESSION_SECRET", "platform-user-tests-only-session-secret");
  try {
    expect((await resendInvite(rootId)).status).toBe(200);
    expect(mail).toHaveBeenCalledWith(expect.objectContaining({ to: "root@example.test" }));
  } finally {
    vi.unstubAllEnvs();
  }
});
