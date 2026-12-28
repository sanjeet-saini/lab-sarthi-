"use client";
import { useState } from "react";
import { Brand, Notice } from "./ui";
import { phoneDraft, normalizeIndianMobile } from "@/lib/phone";
export function ProfileForm({
  token,
  reset = false,
  accountCode,
  initial,
  mustChange = false,
}: {
  token?: string;
  reset?: boolean;
  accountCode?: string;
  initial?: { name: string; phone: string | null };
  mustChange?: boolean;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [phone, setPhone] = useState(initial?.phone ?? "");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  function cancel() {
    setName(initial?.name ?? "");
    setPhone(initial?.phone ?? "");
    setPassword("");
    setConfirm("");
    setCurrentPassword("");
    setMessage("");
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (reset && password !== confirm) {
      setMessage("The two passwords must match");
      return;
    }
    if (!reset && !normalizeIndianMobile(phone)) {
      setMessage("Enter a valid Indian mobile number");
      return;
    }
    setBusy(true);
    try {
      const response = await fetch("/api/profile", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          token,
          reset,
          name,
          phone,
          password,
          currentPassword,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      location.assign("/");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to save");
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="profile-page">
      <section className="panel">
        <Brand />
        {accountCode && <p>Account ID: {accountCode}</p>}
        <h1>
          {reset
            ? "Reset your password"
            : token
              ? "Your lab workspace awaits."
              : "My profile"}
        </h1>
        <p className="muted">
          {reset
            ? "Choose a new password for your account."
            : token
              ? "Set your details and choose a secure password."
              : mustChange
                ? "Choose a new password before continuing."
                : "Keep your details up to date."}
        </p>
        <form onSubmit={submit}>
          {!reset && (
            <>
              <label>
                Full name
                <input
                  required
                  maxLength={150}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                />
              </label>
              <label>
                Mobile number
                <input
                  required
                  type="tel"
                  value={phone}
                  onChange={(e) => {
                    setPhone(phoneDraft(e.target.value));
                    e.target.setCustomValidity("");
                  }}
                  onBlur={(e) =>
                    e.target.setCustomValidity(
                      normalizeIndianMobile(phone)
                        ? ""
                        : "Enter a valid Indian mobile number",
                    )
                  }
                />
              </label>
            </>
          )}
          {!token && (
            <label>
              Current password
              <input
                type="password"
                autoComplete="current-password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
              />
            </label>
          )}
          <label>
            {token ? "Password" : "New password"}
            <input
              type="password"
              autoComplete="new-password"
              required={!!token || mustChange}
              minLength={12}
              maxLength={256}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
          {reset && (
            <label>
              Repeat password
              <input
                required
                type="password"
                autoComplete="new-password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
              />
            </label>
          )}
          <div className="form-actions">
            <button type="button" onClick={cancel}>
              Cancel
            </button>
            <button disabled={busy} className="primary">
              {busy
                ? "Saving…"
                : reset
                  ? "Set password"
                  : token
                    ? "Activate account"
                    : "Save profile"}
            </button>
          </div>
          <Notice message={message} />
        </form>
      </section>
    </main>
  );
}
