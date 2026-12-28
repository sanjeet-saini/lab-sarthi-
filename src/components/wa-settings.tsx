"use client";
import { useEffect, useState } from "react";
import { SearchSelect } from "./ui";
import { waEnglish, waHindi, type WaSettings } from "@/lib/wa-messages";
export async function waRequest(endpoint: string, body?: unknown) {
  const r = await fetch(endpoint, {
    cache: "no-store",
    ...(body
      ? {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        }
      : {}),
  });
  const json = await r.json();
  if (!r.ok) throw new Error(json.error || "Unable to complete the request.");
  return json;
}
const defaults = {
  provider: "qr",
  language: "en",
  daily: 300,
  english: waEnglish,
  hindi: waHindi,
  autoPatient: false,
  autoDoctor: false,
  template: "",
} as const;
type Status = {
  labId: string;
  metaNumber?: string;
  metaWaba?: string;
  status: string;
  qr: string | null;
  notice: boolean;
  metaHint?: string;
  linkedName?: string;
  linkedNumber?: string;
  templates: { name: string; language: string; compatible: boolean }[];
  settings: WaSettings;
};
const endpoint = "/api/whatsapp";
export function WaSettingsPanel() {
  const [a, setA] = useState<Status>(),
    [s, setS] = useState<WaSettings>(defaults),
    [msg, note] = useState(""),
    [accept, check] = useState(false),
    [busy, lock] = useState(false),
    [verify, setVerify] = useState("");
  const empty = { number: "", waba: "", token: "", secret: "" };
  const [m, meta] = useState(empty);
  useEffect(() => {
    let live = true;
    let timer: ReturnType<typeof setTimeout>;
    async function poll(first: boolean) {
      try {
        const d = await waRequest(endpoint);
        if (live) {
          setA(d);
          if (first) {
            setS({ ...defaults, ...d.settings });
            meta({
              ...empty,
              number: d.metaNumber || "",
              waba: d.metaWaba || "",
            });
          }
        }
      } catch (e) {
        if (live) note((e as Error).message);
      } finally {
        if (live) timer = setTimeout(() => poll(false), 3000);
      }
    }
    void poll(true);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, []);
  async function act(action: string, fields = {}) {
    lock(true);
    note("");
    try {
      const result = await waRequest(endpoint, { action, ...fields });
      if (action === "meta") {
        setVerify(result.verify || "");
        meta({ ...m, token: "", secret: "" });
      }
      setA(await waRequest(endpoint));
      note(action === "test" ? "Test message queued." : "Saved.");
    } catch (e) {
      note((e as Error).message);
    } finally {
      lock(false);
    }
  }
  return (
    <div className="stack wa-panel">
      <section className="panel stack">
        <h2>WhatsApp Web</h2>
        <p role="status">
          {a?.status === "logged_out"
            ? "Disconnected — scan again"
            : a?.status === "connected"
              ? "Connected · " +
                [a.linkedName, a.linkedNumber].filter(Boolean).join(" · ")
              : a?.status || "Loading…"}
        </p>
        {a && !a.notice && (
          <label>
            <input
              type="checkbox"
              checked={accept}
              onChange={(e) => check(e.target.checked)}
            />{" "}
            I understand this is an unofficial linked device. WhatsApp may
            restrict this number. Send reports only to the patient and referring
            doctor.
          </label>
        )}
        {a?.qr && (
          <img
            alt="Scan with WhatsApp Linked devices"
            src={a.qr}
            width={220}
            height={220}
            style={{ maxWidth: "100%", height: "auto" }}
          />
        )}
        <p>On the lab phone, open WhatsApp → Linked devices → Link a device.</p>
        <div className="toolbar">
          {a && ["disconnected", "logged_out"].includes(a.status) ? (
            <button
              disabled={busy || (!accept && !a.notice)}
              onClick={() => act("connect", { accept })}
            >
              Connect WhatsApp
            </button>
          ) : (
            <button disabled={busy || !a} onClick={() => act("disconnect")}>
              Disconnect
            </button>
          )}
          <button
            disabled={busy || a?.status !== "connected"}
            onClick={() => act("test")}
          >
            Send test message to me
          </button>
        </div>
      </section>
      <form
        className="panel stack"
        onSubmit={(e) => {
          e.preventDefault();
          void act("meta", m);
        }}
      >
        <h2>Meta WhatsApp Cloud API</h2>
        {a?.metaHint && (
          <>
            <p>{a.metaHint}</p>
            <details>
              <summary>Approved Meta templates ({a.templates.length})</summary>
              <ul>
                {a.templates.map((t) => (
                  <li key={t.name + "/" + t.language}>
                    {t.name} ({t.language}) ·{" "}
                    {t.compatible
                      ? "Available for reports"
                      : "Requires a Utility document header and three body variables"}
                  </li>
                ))}
              </ul>
            </details>
          </>
        )}
        {(["number", "waba", "token", "secret"] as const).map((k, i) => (
          <label key={k}>
            {
              [
                "Phone number ID",
                "WhatsApp Business Account ID",
                "Permanent access token",
                "App secret",
              ][i]
            }
            <input
              required={i < 2 || !a?.metaHint}
              placeholder={
                i >= 2 && a?.metaHint ? "Leave blank to keep saved value" : ""
              }
              pattern={i < 2 ? "[0-9]{5,30}" : undefined}
              type={i < 2 ? "text" : "password"}
              autoComplete="off"
              value={m[k]}
              onChange={(e) => meta({ ...m, [k]: e.target.value })}
            />
          </label>
        ))}
        <div>
          <button disabled={busy}>Verify &amp; save</button>{" "}
          <button
            type="button"
            onClick={() =>
              meta({
                ...empty,
                number: a?.metaNumber || "",
                waba: a?.metaWaba || "",
              })
            }
          >
            Cancel
          </button>
        </div>
        {verify && (
          <p style={{ overflowWrap: "anywhere" }}>
            Copy this webhook verify token now: <code>{verify}</code>
          </p>
        )}
        <details>
          <summary>How to connect Meta</summary>
          <p>
            In Meta for Developers, create a business app and add WhatsApp. Add
            and verify your business phone. Copy its phone number ID and
            business account ID. In Business Settings, assign the WhatsApp
            account to a system user and generate a permanent token with
            whatsapp_business_management and whatsapp_business_messaging
            permissions. Copy the app secret from App Settings.
          </p>
          <p>
            In WhatsApp Manager submit a Utility template with a document header
            and three numbered body variables. Choose its approved language
            below.
          </p>
          <p>
            {
              "Hello {{1}}, your report from {{2}} is ready. View it privately: {{3}}"
            }
          </p>
          <p>
            {"नमस्ते {{1}}, {{2}} की आपकी रिपोर्ट तैयार है। यहाँ देखें: {{3}}"}
          </p>
          <p>
            In the app’s WhatsApp webhook settings, subscribe to messages and
            use the callback URL shown below with the verify token.
          </p>
          <p style={{ overflowWrap: "anywhere" }}>
            {typeof window !== "undefined" &&
              a &&
              location.origin + "/api/whatsapp/meta/webhook/" + a.labId}
          </p>
        </details>
      </form>
      <form
        className="panel stack"
        onSubmit={(e) => {
          e.preventDefault();
          void act("settings", { settings: s });
        }}
      >
        <h2>Report delivery</h2>
        <SearchSelect
          label="How to send"
          options={[
            { id: "qr", name: "WhatsApp Web (scan QR)" },
            { id: "meta", name: "Meta WhatsApp Cloud API (official)" },
          ]}
          value={s.provider!}
          onChange={(v) =>
            setS({ ...s, provider: v as WaSettings["provider"] })
          }
        />
        <SearchSelect
          label="Report ready template"
          options={[
            { id: "", name: "Choose a template" },
            ...(a?.templates || [])
              .filter((t) => t.compatible)
              .map((t) => ({
                id: t.name + "/" + t.language,
                name: t.name + " · " + t.language,
              })),
          ]}
          value={s.template || ""}
          onChange={(template) => setS({ ...s, template })}
        />
        <SearchSelect
          label="Message language for WhatsApp Web"
          options={[
            { id: "en", name: "English" },
            { id: "hi", name: "Hindi" },
          ]}
          value={s.language!}
          onChange={(v) => setS({ ...s, language: v as "en" | "hi" })}
        />
        {(["english", "hindi"] as const).map((k) => (
          <label key={k}>
            {k === "english" ? "English message" : "Hindi message"}
            <textarea
              required
              maxLength={2000}
              value={s[k]}
              onChange={(e) => setS({ ...s, [k]: e.target.value })}
            />
          </label>
        ))}
        <p>
          Use {"{patient}, {lab} and {link}"}. Keep the private report link in
          both messages.
        </p>
        <label>
          Daily message limit
          <input
            type="number"
            min={1}
            max={28800}
            required
            value={s.daily}
            onChange={(e) => setS({ ...s, daily: Number(e.target.value) })}
          />
        </label>
        {(["autoPatient", "autoDoctor"] as const).map((k) => (
          <label key={k}>
            <input
              type="checkbox"
              checked={s[k]}
              onChange={(e) => setS({ ...s, [k]: e.target.checked })}
            />{" "}
            Send automatically on approval to the{" "}
            {k === "autoDoctor" ? "referring doctor" : "patient"}
          </label>
        ))}
        <div>
          <button
            disabled={
              busy ||
              !s.english?.includes("{link}") ||
              !s.hindi?.includes("{link}")
            }
          >
            Save
          </button>{" "}
          <button
            type="button"
            onClick={() => setS({ ...defaults, ...a?.settings })}
          >
            Cancel
          </button>
        </div>
      </form>
      <p role="status">{msg}</p>
    </div>
  );
}
