import { mkdir, readFile, writeFile, rename, unlink } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { seal, unseal } from "./crypto.mjs";
export async function authStore(lab, lib, root) {
  if (!/^[0-9a-f-]{36}$/i.test(lab)) throw new Error("Invalid laboratory");
  const dir = join(root, lab);
  await mkdir(dir, { recursive: true, mode: 0o700 });
  const file = join(dir, "session.enc");
  let state;
  try {
    state = JSON.parse(
      unseal(lab, await readFile(file, "utf8")),
      lib.BufferJSON.reviver,
    );
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
    state = { creds: lib.initAuthCreds(), keys: {} };
  }
  let pending = Promise.resolve();
  let cleared = false;
  function save() {
    if (cleared) return Promise.resolve();
    const encoded = seal(lab, JSON.stringify(state, lib.BufferJSON.replacer));
    pending = pending
      .catch(() => {})
      .then(async () => {
        const temp = file + "." + randomUUID();
        await writeFile(temp, encoded, { mode: 0o600 });
        await rename(temp, file);
      });
    return pending;
  }
  return {
    auth: {
      creds: state.creds,
      keys: {
        async get(type, ids) {
          return Object.fromEntries(
            ids
              .filter((id) => state.keys[type]?.[id])
              .map((id) => [
                id,
                type === "app-state-sync-key"
                  ? lib.proto.Message.AppStateSyncKeyData.fromObject(
                      state.keys[type][id],
                    )
                  : state.keys[type][id],
              ]),
          );
        },
        async set(values) {
          for (const [type, items] of Object.entries(values)) {
            const keys = (state.keys[type] ??= {});
            for (const [id, v] of Object.entries(items)) {
              if (v) keys[id] = v;
              else delete keys[id];
            }
          }
          await save();
        },
      },
    },
    save,
    async clear() {
      cleared = true;
      await pending.catch(() => {});
      await unlink(file).catch((e) => {
        if (e.code !== "ENOENT") throw e;
      });
    },
  };
}
/** @returns {import("../../src/lib/wa-messages").WhatsAppSender} */
export function qrSender(socket) {
  return {
    async send(job) {
      const jid = job.phone.replace(/\D/g, "") + "@s.whatsapp.net";
      const sent = await socket.sendMessage(
        jid,
        job.pdf
          ? {
              document: job.pdf,
              mimetype: "application/pdf",
              fileName: "report.pdf",
              caption: job.body,
            }
          : { text: job.body },
      );
      return sent.key.id;
    },
  };
}
