import { randomUUID } from "node:crypto";
import { mkdir, rm } from "node:fs/promises";
import { resolve } from "node:path";
import { afterAll, beforeAll, expect, it, vi } from "vitest";
import { eq, sql } from "drizzle-orm";
import { createTestDatabase, type TestDatabase } from "../helpers/pglite";
import { cleanupDummySmoke, runDummySmoke, SmokeFailure } from "../../scripts/smoke-dummy";
import { withPlatform } from "../../src/server/db/tenant";
import { labs, users } from "../../src/server/db/schema";

let database: TestDatabase;
const root = resolve(".cache", `smoke-${randomUUID()}`);
const saved = { DATA_DIR: process.env.DATA_DIR, TEMP: process.env.TEMP, TMP: process.env.TMP, TMPDIR: process.env.TMPDIR };
beforeAll(async () => {
  await mkdir(root, { recursive: true });
  process.env.DATA_DIR = root;
  const temporary = resolve(".cache/qa-tmp/smoke-browser");
  await mkdir(temporary, { recursive: true });
  process.env.TEMP = process.env.TMP = process.env.TMPDIR = temporary;
  database = await createTestDatabase();
});
afterAll(async () => {
  await database?.close();
  for (const [name, value] of Object.entries(saved)) { if (value === undefined) delete process.env[name]; else process.env[name] = value; }
  await rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 250 });
});

it("runs real CBC + Lipid services/PDF/verification and reconciles one ₹1 debit, then cleans only its own lab", async () => {
  const otherId = randomUUID();
  await withPlatform(tx => tx.insert(labs).values({ id: otherId, name: "Do not touch" }));
  try {
    await expect(withPlatform(tx => tx.execute(sql`select cleanup_dummy_smoke_history(${otherId}::uuid, ${`zz-dummy-smoke-${Date.now()}`}, ${randomUUID()}::uuid, ${randomUUID()}::uuid)`))).rejects.toThrow();
    let result;
    try { result = await runDummySmoke(); }
    catch (error) { if (error instanceof SmokeFailure) throw error.cause; throw error; }
    expect(result.checks).toHaveLength(7);
    expect(result.checks.every(c => c.status === "PASS")).toBe(true);
    expect(await withPlatform(tx => tx.select().from(labs).where(eq(labs.id, result.ids.labId)))).toEqual([]);
    expect(await withPlatform(tx => tx.select().from(users).where(eq(users.labId, result.ids.labId)))).toEqual([]);
    expect(await withPlatform(tx => tx.select().from(labs).where(eq(labs.id, otherId)))).toHaveLength(1);
  } finally { await withPlatform(tx => tx.delete(labs).where(eq(labs.id, otherId))); }
}, 60000);

it("--keep preserves the created IDs, unusable passwords and report until explicit scoped cleanup", async () => {
  let result;
  try { result = await runDummySmoke({ keep: true }); }
  catch (error) { if (error instanceof SmokeFailure) { await cleanupDummySmoke(error.ids); throw error.cause; } throw error; }
  try {
    expect(result.checks.every(c => c.status === "PASS")).toBe(true);
    expect(result.ids.slug).toMatch(/^zz-dummy-smoke-/);
    const members = await withPlatform(tx => tx.select().from(users).where(eq(users.labId, result.ids.labId)));
    expect(members).toHaveLength(2);
    expect(members.every(u => u.passwordHash === null)).toBe(true);
    await expect(cleanupDummySmoke({ ...result.ids, slug: `zz-dummy-smoke-${Date.now()+1}` })).rejects.toThrow("unowned lab");
    expect(await withPlatform(tx => tx.select().from(labs).where(eq(labs.id, result.ids.labId)))).toHaveLength(1);
  } finally { await cleanupDummySmoke(result.ids); }
}, 60000);

it("cleans its partial fixture and returns a FAIL table when a service fails", async () => {
  const records = await import("../../src/server/records");
  const failure = vi.spyOn(records,"saveDoctor").mockRejectedValueOnce(new Error("Deliberate dummy service failure"));
  let error: unknown;
  try { await runDummySmoke(); } catch (caught) { error=caught; } finally {failure.mockRestore();}
  expect(error).toBeInstanceOf(SmokeFailure);
  const result=error as SmokeFailure;
  expect(result.ids.patientId).toBeDefined();
  expect(result.checks.some(c=>c.status==="FAIL")).toBe(true);
  expect(result.checks.at(-1)).toEqual({check:"Remove this invocation's lab and files",status:"PASS"});
  expect(await withPlatform(tx=>tx.select().from(labs).where(eq(labs.id,result.ids.labId)))).toEqual([]);
  expect(await withPlatform(tx=>tx.select().from(users).where(eq(users.labId,result.ids.labId)))).toEqual([]);
});
