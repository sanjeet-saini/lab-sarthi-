"use client";
import { useState, useEffect } from "react";
import { waRequest } from "./wa-settings";
import { normalizeIndianMobile } from "@/lib/phone";
const empty = {
  key: "",
  number: "",
  name: "",
  namespace: "",
  language: "en",
  fee: 0,
  hint: "",
};
export function WaPlatform() {
  const [saved, reset] = useState(empty),
    [v, set] = useState(empty),
    [msg, note] = useState(""),
    [busy, lock] = useState(false);
  async function load() {
    const r = await waRequest("/api/whatsapp/platform"),
      data = { ...empty, ...r };
    reset(data);
    set(data);
  }
  useEffect(() => {
    void load().catch((e) => note(e.message));
  }, []);
  async function submit(test: boolean) {
    lock(true);
    try {
      await waRequest(
        "/api/whatsapp/platform",
        test ? { action: "test" } : { action: "save", ...v },
      );
      await load();
      note(test ? "Test OTP requested." : "Saved.");
    } catch (e) {
      note((e as Error).message);
    } finally {
      lock(false);
    }
  }
  return (
    <form
      className="panel stack wa-panel"
      onSubmit={(e) => {
        e.preventDefault();
        void submit(false);
      }}
    >
      <h2>Integrations · MSG91 WhatsApp (login OTP)</h2>
      {(["key", "number", "name", "namespace", "language"] as const).map(
        (k, i) => (
          <label key={k}>
            {
              [
                "Auth key",
                "Integrated WhatsApp number",
                "OTP template name",
                "Template namespace",
                "Template language",
              ][i]
            }
            <input
              type={k === "key" ? "password" : "text"}
              autoComplete="off"
              placeholder={k === "key" && v.hint ? "Saved ····" + v.hint : ""}
              value={v[k] || ""}
              onChange={(e) => set({ ...v, [k]: e.target.value })}
            />
          </label>
        ),
      )}
      <label>
        Report delivery fee per recipient (paise, 0 for free)
        <input
          type="number"
          min={0}
          max={100000}
          required
          value={v.fee}
          onChange={(e) => set({ ...v, fee: Number(e.target.value) })}
        />
      </label>
      <div>
        <button
          disabled={
            busy || Boolean(v.number && !normalizeIndianMobile(v.number))
          }
        >
          Save
        </button>{" "}
        <button type="button" onClick={() => set(saved)}>
          Cancel
        </button>{" "}
        <button
          type="button"
          disabled={busy || !saved.hint}
          onClick={() => submit(true)}
        >
          Send test OTP to my number
        </button>
      </div>
      <p role="status">{msg}</p>
    </form>
  );
}
