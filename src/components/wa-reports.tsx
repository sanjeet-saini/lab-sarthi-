"use client";
import { useEffect, useState } from "react";
import { Modal, Actions } from "./ui";
import { waRequest } from "./wa-settings";
type Preview = {
  people: { role: string; phone: string | null }[];
  message: string;
  link: string;
  connected: boolean;
  official: boolean;
};
type Entry = {
  canShare: boolean;
  id: string;
  phone: string | null;
  caseId: string;
  recipient: string;
  body: string;
  at: string;
  status: string;
  error: string | null;
};
export function WaLog({ caseId }: { caseId?: string }) {
  const [rows, setRows] = useState<Entry[]>([]),
    [msg, note] = useState(""),
    [reload, refresh] = useState(0);
  useEffect(() => {
    let live = true;
    async function load() {
      try {
        const r = await waRequest(
          "/api/whatsapp?view=log" + (caseId ? "&case=" + caseId : ""),
        );
        if (live) setRows(r);
      } catch (e) {
        if (live) note((e as Error).message);
      }
    }
    void load();
    const t = setInterval(load, 6000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, [caseId, reload]);
  return (
    <section className="stack">
      <h2>WhatsApp delivery log</h2>
      {!rows.length && <p>No deliveries yet.</p>}
      {rows.map((r) => (
        <article key={r.id} className="panel">
          <strong>
            {r.recipient} · {r.phone || "No valid mobile"}
          </strong>
          <p>
            {r.status === "pending" ? "Queued" : r.status} ·{" "}
            {new Date(r.at).toLocaleString("en-IN")} {r.error}
          </p>
          {r.status === "failed" && r.caseId && (
            <Actions
              items={[
                {
                  label: "Retry",
                  onClick: async () => {
                    try {
                      await waRequest("/api/whatsapp", {
                        action: "retry",
                        id: r.id,
                        caseId: r.caseId,
                      });
                      refresh((n) => n + 1);
                    } catch (e) {
                      note((e as Error).message);
                    }
                  },
                },
                ...(r.phone && r.canShare
                  ? [
                      {
                        label: "Click to chat",
                        href:
                          "https://wa.me/" +
                          r.phone.replace(/\D/g, "") +
                          "?text=" +
                          encodeURIComponent(r.body),
                      },
                    ]
                  : []),
              ]}
            />
          )}
        </article>
      ))}
      <p role="status">{msg}</p>
    </section>
  );
}
export function WaDialog({
  caseId,
  close,
}: {
  caseId: string;
  close: () => void;
}) {
  const [p, set] = useState<Preview>(),
    [roles, select] = useState<string[]>([]),
    [body, edit] = useState(""),
    [msg, note] = useState(""),
    [busy, lock] = useState(false),
    [revision, bump] = useState(0);
  useEffect(() => {
    let live = true;
    waRequest("/api/whatsapp?view=preview&case=" + caseId)
      .then((v: Preview) => {
        if (live) {
          set(v);
          edit(v.message);
          select(v.people.filter((x) => x.phone).map((x) => x.role));
        }
      })
      .catch((e) => {
        if (live) note(e.message);
      });
    return () => {
      live = false;
    };
  }, [caseId]);
  return (
    <Modal title="Send on WhatsApp" onClose={close}>
      <div className="stack wa-panel">
        {p?.people.map((r) => (
          <label key={r.role}>
            <input
              type="checkbox"
              disabled={!r.phone}
              checked={roles.includes(r.role)}
              onChange={(e) =>
                select(
                  e.target.checked
                    ? [...roles, r.role]
                    : roles.filter((x) => x !== r.role),
                )
              }
            />{" "}
            {r.role === "doctor" ? "Referring doctor" : "Patient"} ·{" "}
            {r.phone || "Skipped — no valid mobile"}
          </label>
        ))}
        <label>
          Message preview
          <textarea
            value={body}
            readOnly={p?.official}
            maxLength={3500}
            onChange={(e) => edit(e.target.value)}
          />
        </label>
        {p?.official && <small>Meta sends the approved wording. The lab can change the selected template in WhatsApp settings.</small>}
        {p?.connected ? (
          <button
            disabled={busy || !roles.length || !body.includes(p.link)}
            onClick={async () => {
              lock(true);
              try {
                await waRequest("/api/whatsapp", {
                  action: "send",
                  cases: [caseId],
                  roles,
                  message: body,
                });
                note("Delivery request saved.");
                bump((n) => n + 1);
              } catch (e) {
                note((e as Error).message);
              } finally {
                lock(false);
              }
            }}
          >
            Send
          </button>
        ) : (
          p && (
            <>
              <p>Open WhatsApp to share the secure link.</p>
              {p.people
                .filter((r) => r.phone && roles.includes(r.role))
                .map((r) => (
                  <a
                    key={r.role}
                    href={
                      "https://wa.me/" +
                      r.phone!.replace(/\D/g, "") +
                      "?text=" +
                      encodeURIComponent(body)
                    }
                    target="_blank"
                    rel="noopener"
                  >
                    Share with {r.role}
                  </a>
                ))}
            </>
          )
        )}
        <p role="status">{msg}</p>
        <WaLog caseId={caseId} key={revision} />
        <button onClick={close}>Close</button>
      </div>
    </Modal>
  );
}
