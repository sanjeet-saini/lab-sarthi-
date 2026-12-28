"use client";
import { AppLink } from "@/components/app-link";
import { useState } from "react";
import { phoneDraft, normalizeIndianMobile } from "@/lib/phone";

export function SiteSearch({
  links,
  label = "Search",
}: {
  links: { href: string; title: string; description?: string }[];
  label?: string;
}) {
  const [query, setQuery] = useState("");
  const matches = links.filter((link) =>
    `${link.title} ${link.description ?? ""}`
      .toLowerCase()
      .includes(query.toLowerCase()),
  );
  return (
    <div className="site-search">
      <label>
        {label}
        <input
          type="search"
          placeholder="Type to filter…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>
      <div className="site-search-results">
        {matches.map((link) => (
          <AppLink key={link.href} href={link.href}>
            <strong>{link.title}</strong>
            {link.description && <span>{link.description}</span>}
          </AppLink>
        ))}
      </div>
      {!matches.length && <p role="status">No matches. Try another word.</p>}
    </div>
  );
}

export function EnquiryForm({
  demo = false,
  custom = false,
}: {
  demo?: boolean;
  custom?: boolean;
}) {
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = Object.fromEntries(new FormData(form));
    if (!normalizeIndianMobile(String(values.phone))) {
      setStatus("Enter a valid Indian mobile number, such as +91 9876543210.");
      return;
    }
    setBusy(true);
    setStatus("");
    try {
      const response = await fetch("/api/enquiry", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ...values,
          kind: custom ? "custom_pricing" : demo ? "demo" : "contact",
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "Please try again.");
      form.reset();
      setStatus("Thank you. Your enquiry is with our team.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Please try again.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="site-form panel" onSubmit={submit}>
      <label>
        Your name
        <input
          name="name"
          required
          minLength={2}
          maxLength={160}
          autoComplete="name"
        />
      </label>
      <label>
        Lab name
        <input
          name="labName"
          required
          minLength={2}
          maxLength={160}
          autoComplete="organization"
        />
      </label>
      <label>
        Indian mobile
        <input
          name="phone"
          type="tel"
          required
          maxLength={20}
          placeholder="+91 9876543210"
          autoComplete="tel"
          onInput={e => { e.currentTarget.value = phoneDraft(e.currentTarget.value); e.currentTarget.setCustomValidity(""); }}
          onBlur={(event) =>
            event.currentTarget.setCustomValidity(
              normalizeIndianMobile(event.currentTarget.value)
                ? ""
                : "Enter a valid Indian mobile number",
            )
          }
        />
      </label>
      <label>
        Email
        <input
          name="email"
          type="email"
          required
          maxLength={254}
          autoComplete="email"
        />
      </label>
      <label>
        City
        <input
          name="city"
          required
          minLength={2}
          maxLength={160}
          autoComplete="address-level2"
        />
      </label>
      {custom && (
        <>
          <label>
            Number of branches
            <input
              name="branches"
              type="number"
              min="1"
              max="100000"
              step="1"
              required
            />
          </label>
          <label>
            Expected reports per month
            <input
              name="expectedReports"
              type="number"
              min="0"
              max="2147483647"
              step="1"
              required
            />
          </label>
          <label>
            Current software
            <input
              name="currentSoftware"
              required
              maxLength={160}
              placeholder="Enter None if applicable"
            />
          </label>
        </>
      )}
      {demo && (
        <label>
          Preferred date and time (IST)
          <input name="preferredTime" type="datetime-local" required />
          <small>We will confirm availability by email.</small>
        </label>
      )}
      <label className="site-form-wide">
        Message
        <textarea
          name="message"
          required
          minLength={5}
          maxLength={2000}
          rows={5}
        />
      </label>
      <label className="site-honeypot" aria-hidden="true">
        Website
        <input name="website" tabIndex={-1} autoComplete="off" />
      </label>
      <p className="site-form-wide">
        We use these details to respond to your enquiry.{" "}
        <AppLink href="/privacy">
          Read our privacy policy
        </AppLink>
        .
      </p>
      <button className="primary" disabled={busy} type="submit">
        {busy ? "Sending…" : demo ? "Request a demo" : "Send enquiry"}
      </button>
      <p className="site-form-wide" role="status">
        {status}
      </p>
    </form>
  );
}
