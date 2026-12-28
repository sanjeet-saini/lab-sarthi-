import {randomUUID} from "node:crypto";
import {afterAll,beforeAll,expect,it,vi} from "vitest";
import {sql,eq} from "drizzle-orm";
import {createTestDatabase,type TestDatabase} from "../helpers/pglite";
import {withPlatform,withLab} from "../../src/server/db/tenant";
import {labs,users,sessions,trialReminders,wallets} from "../../src/server/db/schema";
import {dispatchMobilePush} from "../../src/server/mobile-push";
let database:TestDatabase;
beforeAll(async()=>{database=await createTestDatabase()});
afterAll(async()=>{await database?.close()});
it("makes no outbound requests while Firebase is disabled",async()=>{
 vi.stubEnv("MOBILE_PUSH_ENABLED","false");const fetch=vi.spyOn(globalThis,"fetch");
 try{await dispatchMobilePush();expect(fetch).not.toHaveBeenCalled()}finally{fetch.mockRestore();vi.unstubAllEnvs()}
});
it("queues alerts only for enrolled lab owners and removes them with the session",async()=>{
 const lab=randomUUID(),other=randomUUID(),user=randomUUID(),session=randomUUID();
 await withPlatform(async tx=>{
  await tx.insert(labs).values([{id:lab,name:"Mobile A",lowBalancePaise:500n},{id:other,name:"Mobile B"}]);
  await tx.insert(users).values({id:user,labId:lab,labRole:"owner",email:"owner@push.test"});
  await tx.insert(sessions).values({id:session,userId:user,expiresAt:new Date(Date.now()+3600000)});
  await tx.insert(wallets).values({ownerType:"lab",ownerId:lab,labId:lab,balancePaise:1000n});
 });
 await withLab(lab,async tx=>{
  await tx.execute(sql`insert into mobile_devices values(${session},${lab},${user},'test-hash','test-ciphertext')`);
 });
 await withPlatform(tx=>tx.insert(trialReminders).values({labId:lab,kind:"day5"}));
 await withLab(lab,async tx=>{
  await tx.update(wallets).set({balancePaise:499n}).where(eq(wallets.labId,lab));
  await tx.update(wallets).set({balancePaise:400n}).where(eq(wallets.labId,lab));
  const events=await tx.select({kind:sql<string>`kind`}).from(sql`mobile_alerts`).orderBy(sql`kind`);
  expect(events.map(e=>e.kind)).toEqual(["trial","wallet"]);
 });
 expect(await withLab(other,tx=>tx.select({id:sql<string>`id`}).from(sql`mobile_alerts`))).toEqual([]);
 await withPlatform(tx=>tx.delete(sessions).where(eq(sessions.id,session)));
 expect(await withLab(lab,tx=>tx.select({id:sql<string>`id`}).from(sql`mobile_alerts`))).toEqual([]);
});
