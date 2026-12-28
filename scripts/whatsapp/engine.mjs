import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { randomInt } from "node:crypto";

import { authStore, qrSender } from "./session.mjs";
import { metaSender } from "./meta.mjs";
import { seal, unseal } from "./crypto.mjs";
export function gapMs() {
  return randomInt(3000, 5001);
}
export function createWorker(scoped, lib, logger, root) {
  const sessions = new Map(),
    retryAt = new Map();
  async function open(lab) {
    const store = await authStore(lab, lib, resolve(root, "whatsapp"));
    const socket = lib.default({
      auth: store.auth,
      logger,
      printQRInTerminal: false,
      markOnlineOnConnect: false,
      syncFullHistory: false,
    });
    const entry = { socket, store };
    sessions.set(lab, entry);
    socket.ev.on("creds.update", () =>
      store
        .save()
        .catch(() => socket.end(new Error("Session storage unavailable"))),
    );
    let events = Promise.resolve();
    socket.ev.on("connection.update", (update) => {
      events = events
        .then(async () => {
          if (sessions.get(lab) !== entry) return;
          if (update.qr)
            await scoped(
              (t) =>
                t`update whatsapp_accounts set qr=${seal(lab + ":qr", update.qr)},status='pairing' where lab_id=${lab} and wanted`,
            );
          if (update.connection === "open")
            await scoped(
              (t) =>
                t`update whatsapp_accounts set status='connected',qr=null,linked_number=${socket.user?.id?.split(":")[0].split("@")[0] || ""},linked_name=${socket.user?.name || ""} where lab_id=${lab} and wanted`,
            );
          if (update.connection === "close") {
            sessions.delete(lab);
            const logout =
              update.lastDisconnect?.error?.output?.statusCode ===
              lib.DisconnectReason.loggedOut;
            if (logout) await store.clear();
            retryAt.set(lab, Date.now() + 5000);
            await scoped(async (t) => {
              const rows =
                await t`update whatsapp_accounts set status=${logout ? "logged_out" : "connecting"},qr=null,updated_at=now(),wanted=${!logout} where lab_id=${lab} and wanted returning lab_id`;
              if (logout && rows.length)
                await t`insert into notifications(lab_id,type,message) values (${lab},'wa_logout_pending','WhatsApp disconnected. Scan the QR code again in Settings.')`;
            });
          }
        })
        .catch(() =>
          process.stderr.write(
            "WhatsApp connection update could not be saved.\n",
          ),
        );
    });
    socket.ev.on("messages.update", (items) => {
      for (const item of items) {
        const n = item.update.status;
        if (!item.key.fromMe || !item.key.id || ![0, 3, 4, 5].includes(n))
          continue;
        const state = n === 0 ? "failed" : n >= 4 ? "read" : "delivered";
        void scoped(
          (t) =>
            t`select wa_observe_receipt(${lab},'qr',${item.key.id},${state},${n === 0 ? "WhatsApp could not deliver the document. Check the recipient number." : null})`,
        ).catch(() => {});
      }
    });
  }
  async function reconcile() {
    const accounts = await scoped(
      (t) =>
        t`select lab_id,wanted,status from whatsapp_accounts where wanted or status='disconnecting'`,
    );
    for (const a of accounts) {
      const lab = a.lab_id;
      if (!a.wanted) {
        const e = sessions.get(lab);
        sessions.delete(lab);
        if (e) {
          await e.socket.logout().catch(() => {});
          e.socket.end();
          await e.store.clear();
        } else
          await (await authStore(lab, lib, resolve(root, "whatsapp"))).clear();
        await scoped(
          (t) =>
            t`update whatsapp_accounts set status='disconnected',linked_number=null,linked_name=null,qr=null where lab_id=${lab} and not wanted`,
        );
      } else if (!sessions.has(lab) && (retryAt.get(lab) || 0) <= Date.now()) {
        await open(lab).catch(() => retryAt.set(lab, Date.now() + 30000));
      }
    }
  }
  async function claim() {
    return scoped(async (t) => {
      const [j] =
        await t`select j.*,a.settings,a.meta,a.templates,a.status as connection,a.updated_at as connection_since,r.snapshot,r.token,r.approved_by,r.pdf_path,r.revoked,r.superseded,c.stage,i.status as invoice_status,p.phone as patient_phone,d.phone as doctor_phone
 from whatsapp_jobs j join whatsapp_accounts a using(lab_id) left join reports r on r.id=j.report_id and r.lab_id=j.lab_id
 left join cases c on c.id=r.case_id left join invoices i on i.id=c.invoice_id left join patients p on p.id=i.patient_id left join doctors d on d.id=i.doctor_id
 where j.status='pending' and coalesce(a.next_send,'-infinity')<=now() and (a.quota_day is distinct from (now() at time zone 'Asia/Kolkata')::date or a.quota_used<coalesce((a.settings->>'daily')::int,300))
 order by j.created_at limit 1 for update of j,a skip locked`;
      if (!j) return;
      const reject = (reason) =>
        t`update whatsapp_jobs set status='failed',error=${reason},updated_at=now() where id=${j.id}`;
      const validPhone = (s) =>
        String(s || "")
          .replace(/\D/g, "")
          .replace(/^(91|0)(?=[6-9]\d{9}$)/, "");
      if (
        j.report_id &&
        (j.revoked ||
          j.superseded ||
          !j.pdf_path ||
          !["report_ready", "delivered"].includes(j.stage) ||
          j.invoice_status === "cancelled" ||
          validPhone(j.phone) !==
            validPhone(
              j.recipient === "patient" ? j.patient_phone : j.doctor_phone,
            ))
      ) {
        await reject(
          "The report or recipient has changed. Check the case before sharing.",
        );
        return;
      }
      const template = j.templates.find(
        (x) =>
          x.compatible && x.name + "/" + x.language === j.settings.template,
      );
      const qr = sessions.get(j.lab_id)?.socket;
      const meta = j.report_id && j.meta && template;
      const qrReady = qr?.user && j.connection === "connected";
      const provider =
        meta &&
        !j.fallback_provider &&
        (j.settings.provider === "meta" || !qrReady)
          ? "meta"
          : qrReady
            ? "qr"
            : meta && !j.fallback_provider
              ? "meta"
              : null;
      if (!provider) {
        if (
          j.connection === "connecting" &&
          Date.now() - new Date(j.connection_since).getTime() < 300_000
        ) {
          await t`update whatsapp_accounts set next_send=now()+interval '5 seconds' where lab_id=${j.lab_id}`;
          return;
        }
        await reject("No connected sender. Reconnect or use click-to-chat.");
        return;
      }
      if (j.report_id) {
        const [platform] =
          await t`select wa_fee_paise as fee from platform_settings where id=1`;
        j.fee = platform?.fee || 0;
        if (j.fee) {
          const [w] =
            await t`select * from wallets where lab_id=${j.lab_id} and owner_type='lab' for update`;
          if (!w || BigInt(w.balance_paise) < BigInt(j.fee)) {
            await reject("Add credit to the lab wallet before retrying.");
            return;
          }
          j.trial_fee = Math.min(Number(w.trial_credit_remaining_paise), j.fee);
          await t`update wallets set balance_paise=balance_paise-${j.fee},trial_credit_remaining_paise=trial_credit_remaining_paise-${j.trial_fee} where id=${w.id}`;
          await t`insert into wallet_ledger(lab_id,wallet_id,user_id,type,amount_paise,trial_amount_paise,ref,reason) values(${j.lab_id},${w.id},${j.approved_by},'charge',${-j.fee},${j.trial_fee},${"wa:" + j.id + ":" + j.attempts},'WhatsApp report delivery')`;
        }
      }
      await t`update whatsapp_accounts set next_send=now()+${gapMs()}*interval '1 millisecond',quota_used=case when quota_day=(now() at time zone 'Asia/Kolkata')::date then quota_used+1 else 1 end,quota_day=(now() at time zone 'Asia/Kolkata')::date where lab_id=${j.lab_id}`;
      await t`update whatsapp_jobs set status='sending',attempts=attempts+1,provider=${provider},started_at=now(),updated_at=now(),fee=${j.fee},trial_fee=${j.trial_fee} where id=${j.id}`;
      return { ...j, template, provider };
    });
  }
  async function refund(t, j) {
    if (!j.fee) return;
    const [w] =
      await t`update wallets set balance_paise=balance_paise+${j.fee},trial_credit_remaining_paise=trial_credit_remaining_paise+${j.trial_fee} where lab_id=${j.lab_id} and owner_type='lab' returning id`;
    await t`insert into wallet_ledger(lab_id,wallet_id,user_id,type,amount_paise,trial_amount_paise,ref,reason) values(${j.lab_id},${w.id},${j.approved_by},'refund',${j.fee},${j.trial_fee},${"wa-refund:" + j.id + ":" + j.attempts},'WhatsApp delivery refund')`;
  }
  async function dispatch(j) {
    let messageId;
    try {
      const path = j.report_id
        ? resolve(root, "reports", j.lab_id, j.report_id + ".pdf")
        : null;
      if (path && path !== resolve(j.pdf_path))
        throw Error("PDF is unavailable.");
      const pdf = path ? await readFile(path) : undefined;
      if(pdf && pdf.subarray(0,5).toString()!=="%PDF-")throw Error("PDF is unavailable.");
      const sender =
        j.provider === "meta"
          ? metaSender(
              JSON.parse(unseal(j.lab_id + ":meta", j.meta)),
              j.template,
            )
          : qrSender(sessions.get(j.lab_id).socket);
      messageId = await sender.send({
        phone: j.phone,
        body: j.body,
        pdf,
        patient: j.snapshot?.patient?.name,
        lab: j.snapshot?.lab?.name,
        link: new URL("/r/" + j.token, process.env.APP_URL).href,
      });
    } catch (e) {
      const msg =
        /^(Reconnect Meta|Select an approved|Confirm that|Meta could)/.test(
          e.message,
        )
          ? e.message
          : "Delivery could not be confirmed. Check WhatsApp before retrying.";
      await scoped(async (t) => {
        await refund(t, j);
        const fallback =
          j.provider === "meta" &&
          e.rejected &&
          sessions.get(j.lab_id)?.socket.user;
        await t`update whatsapp_jobs set status=${fallback ? "pending" : "failed"},fallback_provider=${fallback ? "qr" : null},fee=0,trial_fee=0,error=${msg},updated_at=now() where id=${j.id}`;
      });
      return;
    }
    await scoped(async (t) => {
      await t`update whatsapp_accounts set next_send=now()+${gapMs()}*interval '1 millisecond' where lab_id=${j.lab_id}`;
      await t`select pg_advisory_xact_lock(hashtextextended(${j.lab_id + j.provider + messageId},0))`;
      const [early] =
        await t`delete from whatsapp_receipts where lab_id=${j.lab_id} and provider=${j.provider} and message_id=${messageId} returning status,error`;
      await t`update whatsapp_jobs set status=${early?.status || "sent"},error=${early?.error || null},message_id=${messageId},updated_at=now() where id=${j.id}`;
    });
  }
  async function recover() {
    await scoped(
      (t) =>
        t`delete from whatsapp_receipts where created_at < now()-interval '1 day'`,
    );
    await scoped(
      (t) =>
        t`update whatsapp_accounts set status='connecting',qr=null,updated_at=now() where wanted`,
    );
    await scoped(async (t) => {
      const interrupted =
        await t`select j.*,r.approved_by from whatsapp_jobs j left join reports r on r.id=j.report_id where j.status='sending' for update of j`;
      for (const j of interrupted) {
        await refund(t, j);
        await t`update whatsapp_jobs set status='failed',fee=0,trial_fee=0,error='Worker restarted during dispatch. Check delivery before retrying.',updated_at=now() where id=${j.id}`;
      }
    });
  }
  return {
    recover,
    reconcile,
    claim,
    dispatch,
    close() {
      for (const e of sessions.values()) e.socket.end();
      sessions.clear();
    },
  };
}
