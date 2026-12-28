import postgres from "postgres";
import * as lib from "@whiskeysockets/baileys";
import pino from "pino";
import { createHmac } from "node:crypto";
import { setTimeout as pause } from "node:timers/promises";
import { createWorker } from "./engine.mjs";
import { seal } from "./crypto.mjs";
const logger = pino({ level: "silent" });
const root = process.env.DATA_DIR || "/data";
export async function run() {
  seal("startup", "test");
  const db = postgres(process.env.DATABASE_URL, { max: 5, onnotice: () => {} });
  const lock = await db.reserve();
  const [held] = await lock`select pg_try_advisory_lock(812374143) as owned`;
  if (!held.owned) {
    lock.release();
    await db.end();
    throw Error("Worker already active");
  }
  const scoped = (fn) =>
    db.begin(async (tx) => {
      await tx`select set_config('app.platform','on',true)`;
      return fn(tx);
    });
  let stopping = false;
  for (const signal of ["SIGTERM", "SIGINT"])
    process.once(signal, () => {
      stopping = true;
    });
  const engine = createWorker(scoped, lib, logger, root);
  let nextSync = 0;
  try {
    await engine.recover();
    while (!stopping) {
      if (Date.now() >= nextSync) {
        await engine.reconcile();
        nextSync = Date.now() + 4000;
        const [pending] = await scoped(
          (t) =>
            t`update notifications set wa_notify_after=now()+interval '5 minutes' where id=(select id from notifications where type='wa_logout_pending' and coalesce(wa_notify_after,'-infinity')<=now() order by created_at limit 1 for update skip locked) returning id`,
        );
        if (pending) {
          const body = JSON.stringify({ id: pending.id }),
            sign = createHmac("sha256", process.env.WA_SESSION_KEY)
              .update(body)
              .digest("hex");
          await fetch(
            new URL(
              "/api/whatsapp/notify",
              process.env.WA_INTERNAL_URL || process.env.APP_URL,
            ),
            {
              method: "POST",
              headers: { "x-wa-signature": sign },
              body,
              signal: AbortSignal.timeout(8000),
            },
          ).catch(() => {});
        }
      }
      const j = await engine.claim();
      if (j) await engine.dispatch(j);
      else await pause(750);
    }
  } finally {
    engine.close();
    lock.release();
    await db.end();
  }
}
