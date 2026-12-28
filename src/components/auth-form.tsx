"use client";
import { tenantBrand } from "@/lib/tenant-brand";
import { normalizeIndianMobile } from "@/lib/phone";
import { AppLink } from "@/components/app-link";
import { useEffect, useState } from "react";
import { Capacitor } from "@capacitor/core";
import type { SignInOptions } from "@/server/auth/sso";
import { captchaToken, type CaptchaAction } from "@/lib/recaptcha";
import { CaptchaNote } from "./captcha-note";
import { KeyRound, LockKeyhole, UserRound } from "lucide-react";
import { IconField } from "./icon-field";
import { ProviderIcon } from "./provider-icon";
import {
  BackToWebsite,
  LoginPanel,
  type LoginContact,
} from "./login-panel";
import { Brand, Notice } from "./ui";
const RESEND_SECONDS = 30;
const CAPTCHA_ACTIONS: Partial<Record<string, CaptchaAction>> = {
  password: "login_password",
  "request-code": "login_code_request",
  "verify-code": "login_code_verify",
};
export function AuthForm({
  password = false,
  options,
  contact,
  notice = "",
}: {
  password?: boolean;
  options: SignInOptions;
  contact: LoginContact;
  notice?: string;
}) {
  const [identifier, setIdentifier] = useState("");
  const [emailInstead, useEmail] = useState(false);
  const [code, setCode] = useState("");
  const [secret, setSecret] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(notice);
  const [fieldError, setFieldError] = useState("");
  const [wait, setWait] = useState(0);
  const [native, setNative] = useState(false);
  const mobile = /^[+\d][\d\s()-]*$/.test(identifier.trim());
  const whatsapp = mobile && options.whatsapp && !emailInstead;
  // Providers refuse embedded app windows, and the return would open elsewhere.
  useEffect(() => setNative(Capacitor.isNativePlatform()), []);
  useEffect(() => {
    if (!wait) return;
    const timer = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);
  const providers = native
    ? []
    : options.providers.filter((provider) => provider !== "company");
  const company = !native && options.providers.includes("company");
  const codeStep = !password && sent;
  function startAgain(byEmail: boolean) {
    useEmail(byEmail);
    setSent(false);
    setWait(0);
    setMessage("");
    setFieldError("");
    setCode("");
  }
  function refuse(text: string) {
    setFieldError(text);
    document.getElementById("identifier")?.focus();
  }
  async function send(
    action: "password" | "request-code" | "verify-code" | "company-sso",
  ) {
    if (action === "company-sso" && !/^[^\s@]+@[^\s@]+$/.test(identifier.trim())) {
      refuse("Enter your work email address first, then choose Company SSO.");
      return;
    }
    if (mobile && !normalizeIndianMobile(identifier)) {
      refuse("Enter a valid Indian mobile number or your registered email.");
      return;
    }
    setBusy(true);
    setMessage("");
    setFieldError("");
    try {
      const protectedAs = CAPTCHA_ACTIONS[action];
      const token =
        options.captchaSiteKey && protectedAs
          ? await captchaToken(options.captchaSiteKey, protectedAs)
          : undefined;
      const response = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          identifier,
          channel: whatsapp ? "whatsapp" : "email",
          ...(action === "password" ? { password: secret } : {}),
          ...(action === "verify-code" ? { code } : {}),
          ...(token ? { captchaToken: token } : {}),
        }),
      });
      const data = await response.json();
      if (response.status === 422) {
        startAgain(emailInstead);
        setFieldError(data.error);
        return;
      }
      if (!response.ok) throw new Error(data.error || "Sign-in failed");
      if (action !== "request-code") location.assign(data.redirect || "/");
      else {
        setSent(true);
        setCode("");
        setWait(RESEND_SECONDS);
        setMessage(
          whatsapp
            ? "If your account is eligible, check WhatsApp for your code. If it does not arrive, use email code instead."
            : "If your account is active, a code has been sent to your registered email.",
        );
      }
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Please try again");
    } finally {
      setBusy(false);
    }
  }
  function submit(e: React.FormEvent) {
    e.preventDefault();
    void send(password ? "password" : sent ? "verify-code" : "request-code");
  }
  return (
    <main className="login-page">
      <LoginPanel contact={contact} />
      <div className="login-side">
        {!native && <BackToWebsite website={contact.website} />}
        <section className="login-card">
          <Brand />
          <h1>Log in to your account</h1>
          {!codeStep && !native && !tenantBrand.name && (
            <p className="login-alt login-new">
              New to Lab Sarthi? <AppLink href="/signup">Create account</AppLink>
            </p>
          )}
          <form onSubmit={submit}>
            {codeStep ? (
              <>
                <label className="field-label" htmlFor="code">
                  Sign-in code
                </label>
                <IconField icon={KeyRound} key="code">
                  <input
                    id="code"
                    key="code"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    required
                    autoFocus
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    placeholder="6-digit code"
                  />
                </IconField>
              </>
            ) : (
              <>
                <label className="field-label" htmlFor="identifier">
                  EMAIL OR MOBILE NUMBER
                </label>
                <IconField icon={UserRound} key="identifier">
                  <input
                    id="identifier"
                    key="identifier"
                    required
                    autoComplete="username"
                    autoFocus
                    value={identifier}
                    aria-invalid={!!fieldError}
                    aria-describedby={fieldError ? "identifier-error" : undefined}
                    onChange={(e) => {
                      setIdentifier(e.target.value);
                      startAgain(false);
                    }}
                    placeholder="you@yourlab.in or 9876543210"
                  />
                </IconField>
                {fieldError && (
                  <p className="field-error" id="identifier-error" role="alert">
                    {fieldError}
                  </p>
                )}
              </>
            )}
            {password && (
              <>
                <label className="field-label" htmlFor="password">
                  Password
                </label>
                <IconField icon={LockKeyhole}>
                  <input
                    id="password"
                    type="password"
                    maxLength={256}
                    required
                    autoComplete="current-password"
                    value={secret}
                    onChange={(e) => setSecret(e.target.value)}
                  />
                </IconField>
              </>
            )}
            <CaptchaNote siteKey={options.captchaSiteKey} />
            <button className="primary" disabled={busy}>
              {busy
                ? "Please wait…"
                : password
                  ? "Sign in"
                  : codeStep
                    ? "Verify & sign in"
                    : whatsapp
                      ? "Send WhatsApp code"
                      : "Email me a code"}
            </button>
            <Notice message={message} />
            {codeStep && (
              <button
                type="button"
                disabled={busy || wait > 0}
                onClick={() => void send("request-code")}
              >
                {wait > 0 ? `Send a new code in ${wait} s` : "Send a new code"}
              </button>
            )}
            {codeStep && (
              <button
                type="button"
                disabled={busy}
                onClick={() => startAgain(false)}
              >
                Change email or number
              </button>
            )}
            {!password && whatsapp && (
              <button type="button" onClick={() => startAgain(true)}>
                Use email code instead
              </button>
            )}
          </form>
          {!codeStep && (
            <>
              <p className="login-alt">
                {password ? "No password? " : "Have a password? "}
                <AppLink href={password ? "/login" : "/login/password"}>
                  {password ? "Sign in with a code" : "Sign in with password"}
                </AppLink>
              </p>
              {(providers.length > 0 || company) && (
                <>
                  <div className="divider">
                    <span>or continue with</span>
                  </div>
                  <div className="sso-buttons">
                    {providers.map((provider) => {
                      const name = `Continue with ${provider[0].toUpperCase()}${provider.slice(1)}`;
                      return (
                        <AppLink
                          className="sso-button"
                          key={provider}
                          href={`/auth/${provider}/redirect`}
                          title={name}
                          aria-label={name}
                        >
                          <ProviderIcon provider={provider} />
                        </AppLink>
                      );
                    })}
                    {company && (
                      <button
                        type="button"
                        className="sso-button sso-wide"
                        disabled={busy}
                        onClick={() => void send("company-sso")}
                      >
                        <ProviderIcon provider="company" />
                        Company SSO
                      </button>
                    )}
                  </div>
                </>
              )}
            </>
          )}
        </section>
      </div>
    </main>
  );
}
