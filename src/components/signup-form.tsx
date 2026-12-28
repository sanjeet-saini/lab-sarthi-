"use client";
import { AppLink } from "@/components/app-link";
import { useState } from "react";
import {
  Building2,
  KeyRound,
  Mail,
  MapPin,
  Smartphone,
  UserRound,
} from "lucide-react";
import { CaptchaNote } from "./captcha-note";
import { IconField } from "./icon-field";
import { NewPassword } from "./new-password";
import { Notice } from "./ui";
import { captchaToken } from "@/lib/recaptcha";
import { phoneDraft, normalizeIndianMobile } from "@/lib/phone";
export function SignupForm({ captchaSiteKey }: { captchaSiteKey: string | null }) {
  const [requestId, setRequestId] = useState(""),
    [status, setStatus] = useState(""),
    [failed, setFailed] = useState(false),
    [busy, setBusy] = useState(false);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const values = Object.fromEntries(new FormData(event.currentTarget));
    if (!requestId && !normalizeIndianMobile(String(values.phone))) {
      setFailed(true);
      setStatus("Enter a valid Indian mobile number");
      return;
    }
    setBusy(true);
    setStatus("");
    setFailed(false);
    try {
      const token =
        !requestId && captchaSiteKey
          ? await captchaToken(captchaSiteKey, "register")
          : undefined;
      const response = await fetch("/api/signup", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(
          requestId
            ? { ...values, action: "verify", requestId }
            : { ...values, acceptTerms: values.acceptTerms === "on", captchaToken: token },
        ),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Please try again");
      if (requestId) location.assign(result.redirect);
      else {
        setRequestId(result.requestId);
        setStatus("Check your email for a six-digit verification code.");
      }
    } catch (error) {
      setFailed(true);
      setStatus(error instanceof Error ? error.message : "Please try again");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      onSubmit={submit}
      className={`site-form ${requestId ? "register-code" : ""}`}
    >
      {requestId ? (
        <>
          <label>
            Verification code
            <IconField icon={KeyRound}>
              <input
                key="code"
                name="code"
                inputMode="numeric"
                pattern="[0-9]{6}"
                required
                autoFocus
                maxLength={6}
                autoComplete="one-time-code"
              />
            </IconField>
          </label>
          <NewPassword />
        </>
      ) : (
        <>
          <div className="register-group">
            <h2>Personal information</h2>
            <label>
              Owner name
              <IconField icon={UserRound}>
                <input
                  name="name"
                  required
                  minLength={2}
                  maxLength={160}
                  autoComplete="name"
                />
              </IconField>
            </label>
            <label>
              Email
              <IconField icon={Mail}>
                <input
                  name="email"
                  type="email"
                  required
                  maxLength={254}
                  autoComplete="email"
                />
              </IconField>
            </label>
            <label>
              Indian mobile
              <IconField icon={Smartphone}>
                <input
                  name="phone"
                  type="tel"
                  required
                  maxLength={20}
                  autoComplete="tel"
                  placeholder="+91 9876543210"
                  onInput={(e) => {
                    e.currentTarget.value = phoneDraft(e.currentTarget.value);
                    e.currentTarget.setCustomValidity("");
                  }}
                  onBlur={(e) =>
                    e.currentTarget.setCustomValidity(
                      normalizeIndianMobile(e.currentTarget.value)
                        ? ""
                        : "Enter a valid Indian mobile number",
                    )
                  }
                />
              </IconField>
            </label>
          </div>
          <div className="register-group">
            <h2>Your lab</h2>
            <label>
              Lab name
              <IconField icon={Building2}>
                <input
                  name="labName"
                  required
                  minLength={2}
                  maxLength={160}
                  autoComplete="organization"
                />
              </IconField>
            </label>
            <label>
              City
              <IconField icon={MapPin}>
                <input
                  name="city"
                  required
                  minLength={2}
                  maxLength={160}
                  autoComplete="address-level2"
                />
              </IconField>
            </label>
            <p className="register-rules">
              Every feature included. Verify your email to create your lab. One
              trial per email, mobile and lab name with city.
            </p>
          </div>
          <label className="site-honeypot" aria-hidden="true">
            Website
            <input name="website" tabIndex={-1} autoComplete="off" />
          </label>
          <label className="site-form-wide terms-check">
            <input type="checkbox" name="acceptTerms" required />
            <span>
              I accept the{" "}
              <AppLink signupPolicy href="https://labsarthi.in/terms">
                Terms
              </AppLink>{" "}
              and have read the{" "}
              <AppLink signupPolicy href="https://labsarthi.in/privacy">
                Privacy policy
              </AppLink>
              .
            </span>
          </label>
          <CaptchaNote siteKey={captchaSiteKey} />
        </>
      )}
      <div className="site-form-wide register-actions">
        <Notice message={status} error={failed} />
        <button type="submit" className="primary" disabled={busy}>
          {busy
            ? "Please wait…"
            : requestId
              ? "Verify and start trial"
              : "Send verification code"}
        </button>
        {requestId && (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setRequestId("");
              setStatus("");
            }}
          >
            Cancel
          </button>
        )}
      </div>
    </form>
  );
}
