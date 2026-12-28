"use client";
import { useEffect } from "react";
import { AppLink } from "@/components/app-link";
import { loadRecaptcha } from "@/lib/recaptcha";
/** Google asks for this text wherever its corner badge is hidden. */
export function CaptchaNote({ siteKey }: { siteKey: string | null }) {
  useEffect(() => {
    // The submit reports a script that cannot load.
    if (siteKey) loadRecaptcha(siteKey).catch(() => {});
  }, [siteKey]);
  return siteKey ? (
    <p className="captcha-note">
      Protected by reCAPTCHA. Google{" "}
      <AppLink href="https://policies.google.com/privacy">Privacy Policy</AppLink>{" "}
      and{" "}
      <AppLink href="https://policies.google.com/terms">Terms of Service</AppLink>{" "}
      apply.
    </p>
  ) : null;
}
