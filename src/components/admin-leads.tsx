"use client";
import { useState } from "react";
import { AppShell } from "./app-shell";
import { Actions, Notice, SearchSelect } from "./ui";
type Lead = {
  id: string;
  name: string;
  labName: string;
  city: string;
  email: string;
  phone: string;
  kind: string;
  status?: string;
  message: string;
  branches: number | null;
  expectedReports: number | null;
  currentSoftware: string | null;
  preferredTime: string | null;
  createdAt: string;
};
export function AdminLeads({
  name,
  leads,
  role = "super_admin",
  mayManage = false,
}: {
  name: string;
  leads: Lead[];
  role?: string;
  mayManage?: boolean;
}) {
  const [notice, setNotice] = useState("");
  const [kind, setKind] = useState("all"),
    [query, setQuery] = useState("");
  const rows = leads.filter(
    (l) =>
      (kind === "all" || l.kind === kind) &&
      [
        l.name,
        l.labName,
        l.city,
        l.phone,
        l.email,
        l.currentSoftware,
        l.message,
      ]
        .join(" ")
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  return (
    <AppShell
      admin
      name={name}
      role={role}
      section="/admin/leads"
      title="Leads"
      subtitle="Contact, demo, custom pricing and verified trial signups."
    >
      <section className="panel stack lead-inbox">
        <div className="toolbar">
          <label>
            Search leads
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Name, lab, email, mobile or city"
            />
          </label>
          <SearchSelect
            label="Lead type"
            value={kind}
            onChange={setKind}
            options={[
              { id: "all", name: "All types" },
              { id: "contact", name: "Contact" },
              { id: "demo", name: "Demo" },
              { id: "custom_pricing", name: "Custom pricing" },
              { id: "trial_signup", name: "Trial signup" },
            ]}
          />
        </div>
        <Notice message={notice} />
        {rows.map((lead) => (
          <article className="inbox-row" key={lead.id}>
            <header className="lead-heading">
              <div><small>{lead.kind.replaceAll("_", " ")}</small>
                <h2>{lead.labName}</h2><p>{lead.name} · {lead.city}</p></div>
              <span className="lead-status" data-status={lead.status ?? "new"}>{lead.status ?? "new"}</span>
            </header>
            <dl className="lead-details">
              <div><dt>Email</dt><dd><a href={`mailto:${lead.email}`}>{lead.email}</a></dd></div>
              <div><dt>Mobile</dt><dd><a href={`tel:${lead.phone.replace(/\s/g, "")}`}>{lead.phone}</a></dd></div>
              {lead.preferredTime && <div><dt>Preferred time (IST)</dt><dd>{lead.preferredTime.replace("T", " · ")}</dd></div>}
              {lead.branches !== null && <>
                <div><dt>Branches</dt><dd>{lead.branches}</dd></div>
                <div><dt>Reports per month</dt><dd>{lead.expectedReports}</dd></div>
                <div><dt>Current software</dt><dd>{lead.currentSoftware}</dd></div>
              </>}
              <div className="lead-message"><dt>Message</dt><dd>{lead.message}</dd></div>
            </dl>
            <div className="lead-footer">
              <small>Received {new Date(lead.createdAt).toLocaleString("en-IN", {timeZone: "Asia/Kolkata"})} IST</small>
              {mayManage && (
                <Actions
                  items={["new", "contacted", "closed"].map((status) => ({
                    label: "Mark " + status,
                    onClick: async () => {
                      try {
                        const response = await fetch("/api/admin", {
                          method: "POST",
                          headers: { "content-type": "application/json" },
                          body: JSON.stringify({
                            action: "update-lead",
                            id: lead.id,
                            status,
                          }),
                        });
                        if (!response.ok)
                          throw new Error((await response.json()).error);
                        location.reload();
                      } catch (e) {
                        setNotice((e as Error).message);
                      }
                    },
                  }))}
                />
              )}
            </div>
          </article>
        ))}
        {!rows.length && <p className="muted">No leads match these filters.</p>}
      </section>
    </AppShell>
  );
}
