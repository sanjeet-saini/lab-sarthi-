"use client";
import { paymentLabel } from "@/lib/credit";
import type { PricingSlab } from "@/lib/pricing";
import { SlabTable } from "./pricing-table";
import { useState } from "react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  CircleCheck,
  Search,
  Wallet,
} from "lucide-react";
import { formatINR, parsePaise } from "@/lib/money";
import { AppLink } from "./app-link";
import { AppShell } from "./app-shell";
import { RecordModal } from "./record-form";
import { Actions, Notice, SearchSelect } from "./ui";

export type WalletLedgerEntry = {
  id: string;
  actorName?: string | null;
  paymentMode?: string | null;
  paymentReference?: string | null;
  type: string;
  amountPaise: string;
  gstPaise: string;
  reason: string;
  ref: string | null;
  createdAt: string;
};
type WalletData = {
  walletId?: string;
  code?: string;
  plan?: string;
  status?: string;
  trialCreditRemainingPaise?: string;
  trialEndsAt?: string | null;
  balancePaise: string;
  lowBalancePaise: string;
  pricing: {
    month: string;
    count: number;
    current: PricingSlab;
    slabs: PricingSlab[];
    nextThreshold: number | null;
  };
  ledger: WalletLedgerEntry[];
};

export function LabWallet({
  user,
  labName,
  data,
}: {
  user: { name: string; role: string };
  labName: string;
  data: WalletData;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [modal, setModal] = useState(false);
  const [notice, setNotice] = useState("");
  const balance = BigInt(data.balancePaise);
  const lowBalance =
    balance < BigInt(data.lowBalancePaise) ||
    balance < BigInt(data.pricing.current.ratePaise);
  const rows = data.ledger.filter(
    (entry) =>
      (filter === "all" || entry.type === filter) &&
      `${entry.type} ${entry.reason} ${entry.ref ?? ""}`
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  const charged = data.ledger
    .filter((entry) => entry.type === "debit")
    .reduce((sum, entry) => sum - BigInt(entry.amountPaise), 0n);

  async function requestTopUp(draft: Record<string, string>) {
    if (!draft.amount || parsePaise(draft.amount) <= 0n)
      throw new Error("Enter a positive wallet amount");
    if (!draft.reason?.trim() || draft.reason.trim().length > 1000)
      throw new Error("Give a reason of up to 1000 characters");
    const response = await fetch("/api/wallet", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        action: "request-top-up",
        amount: draft.amount,
        reason: draft.reason,
      }),
    });
    const result = await response.json();
    if (!response.ok)
      throw new Error(result.error || "Unable to request a top-up");
    setNotice(
      "Your top-up request has been sent to our team. Your balance will update when credit is added.",
    );
  }

  return (
    <AppShell
      name={user.name}
      role={user.role}
      labName={labName}
      section="/settings/wallet"
      title="Your wallet"
      subtitle="One balance. Every feature. Pay only for the reports you bill."
    >
      <p>Customer ID: {data.code}</p>
      <Notice message={notice} />
      {lowBalance && (
        <div className="notice" role="status" style={{ marginBottom: 22 }}>
          <strong>
            {balance === 0n
              ? "Your wallet is empty."
              : "Your wallet balance is running low."}
          </strong>{" "}
          Request a top-up to keep patient registration moving.
        </div>
      )}
      <div className="cards">
        <div className="stat-card accent">
          <span className="stat-title">Available credit</span>
          <strong>{formatINR(balance)}</strong>
          <small>Your credit never expires</small>
        </div>
        <div className="stat-card">
          <span className="stat-title">
            Current plan: {data.pricing.current.name ?? "Custom"}
          </span>
          <strong>{formatINR(BigInt(data.pricing.current.ratePaise))}</strong>
          <small>One charge per patient case</small>
        </div>
        <div className="stat-card">
          <span className="stat-title">Total charges</span>
          <strong>{formatINR(charged)}</strong>
          <small>Refunds appear separately in your ledger</small>
        </div>
        <div className="stat-card">
          <span className="stat-title">Wallet movements</span>
          <strong>{data.ledger.length.toLocaleString("en-IN")}</strong>
          <small>Every credit and debit is recorded</small>
        </div>
      </div>
      <section className="panel">
        <h2>Monthly report pricing</h2>
        <p>
          {data.status === "trial" &&
            "Trial (" +
              Math.max(
                0,
                Math.ceil(
                  (Date.parse(data.trialEndsAt ?? "") - Date.now()) / 86400000,
                ),
              ) +
              " days left) → "}
          {data.plan === "reseller"
            ? "Reseller’s plan"
            : data.plan === "custom"
              ? "Custom rates"
              : "Standard volume plan"}
        </p>
        <p>
          {data.pricing.count.toLocaleString("en-IN")} reports in{" "}
          {data.pricing.month} (Asia/Kolkata). Current slab{" "}
          {data.pricing.current.from.toLocaleString("en-IN")}–
          {data.pricing.current.to?.toLocaleString("en-IN") ?? "onwards"}.{" "}
          {data.pricing.nextThreshold
            ? "Next slab starts at report " +
              data.pricing.nextThreshold.toLocaleString("en-IN") +
              " · " +
              (data.pricing.nextThreshold - data.pricing.count) +
              " more reports to " +
              (data.pricing.slabs.find(
                (s) => s.from === data.pricing.nextThreshold,
              )?.name ?? "next slab") +
              " " +
              formatINR(
                data.pricing.slabs.find(
                  (s) => s.from === data.pricing.nextThreshold,
                )?.ratePaise ?? 0,
              )
            : "You are in the final slab."}
        </p>
        <SlabTable slabs={data.pricing.slabs} />
      </section>
      <section className="panel">
        <div className="section-heading">
          <div>
            <h2>Wallet ledger</h2>
            <AppLink
              className="button"
              download
              href={"/api/wallet/export?wallet=" + data.walletId}
            >
              Download ledger CSV
            </AppLink>
            <p>
              A permanent record of your credit, report charges and refunds.
            </p>
          </div>
          <button
            className="primary"
            onClick={() => {
              setNotice("");
              setModal(true);
            }}
          >
            <Wallet size={17} />
            Request top-up
          </button>
        </div>
        {data.trialEndsAt &&
          BigInt(data.trialCreditRemainingPaise ?? "0") > 0n && (
            <p>
              Includes{" "}
              {formatINR(BigInt(data.trialCreditRemainingPaise ?? "0"))} of
              trial credit, valid until{" "}
              {new Date(data.trialEndsAt).toLocaleString("en-IN", {
                timeZone: "Asia/Kolkata",
              })}{" "}
              IST. Purchased credit never expires.
            </p>
          )}
        <div className="toolbar">
          <div className="search-input">
            <Search size={16} />
            <input
              aria-label="Search wallet ledger"
              placeholder="Search reason or reference…"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </div>
          <SearchSelect
            label="Movement type"
            value={filter}
            onChange={setFilter}
            options={[
              { id: "all", name: "All movements" },
              { id: "credit", name: "Credits" },
              { id: "trial_credit", name: "Trial credit" },
              { id: "trial_credit_expired", name: "Expired trial credit" },
              { id: "debit", name: "Report charges" },
              { id: "refund", name: "Refunds" },
              { id: "adjustment", name: "Adjustments" },
              { id: "transfer", name: "Transfers" },
            ]}
          />
        </div>
        {rows.length ? (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Movement</th>
                  <th>Amount</th>
                  <th>GST recorded</th>
                  <th>Reason / reference</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((entry) => (
                  <tr key={entry.id}>
                    <td data-label="Date">
                      {new Date(entry.createdAt).toLocaleDateString("en-IN", {
                        timeZone: "Asia/Kolkata",
                        day: "2-digit",
                        month: "short",
                        year: "numeric",
                      })}
                      <small>
                        {new Date(entry.createdAt).toLocaleTimeString("en-IN", {
                          timeZone: "Asia/Kolkata",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </small>
                    </td>
                    <td data-label="Movement">
                      <span className="badge">
                        {BigInt(entry.amountPaise) < 0n ? (
                          <ArrowUpRight size={13} />
                        ) : (
                          <ArrowDownLeft size={13} />
                        )}
                        {entry.type.replaceAll("_", " ")}
                      </span>
                    </td>
                    <td data-label="Amount">
                      <strong>
                        {BigInt(entry.amountPaise) > 0n ? "+" : ""}
                        {formatINR(BigInt(entry.amountPaise))}
                      </strong>
                    </td>
                    <td data-label="GST recorded">
                      {formatINR(BigInt(entry.gstPaise))}
                    </td>
                    <td data-label="Reason">
                      {entry.reason}
                      <small>
                        {entry.actorName || "System"} ·{" "}
                        {paymentLabel(entry)}{" "}
                        {entry.paymentReference}
                      </small>
                      {entry.ref && <small>{entry.ref}</small>}
                    </td>
                    <td data-label="Actions">
                      {BigInt(entry.amountPaise) > 0n && (
                        <Actions
                          items={[
                            {
                              label: "Print receipt",
                              href:
                                "/api/print/wallet?wallet=" +
                                data.walletId +
                                "&receipt=" +
                                entry.id,
                            },
                          ]}
                        />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty-state">
            <CircleCheck
              size={30}
              style={{ margin: "0 auto 15px", opacity: 0.5 }}
            />
            <h3>
              {data.ledger.length
                ? "No matching movements"
                : "Your ledger starts here"}
            </h3>
            <p>
              {data.ledger.length
                ? "Try another search or movement type."
                : "Credit and report charges will appear here as your lab gets started."}
            </p>
          </div>
        )}
        <p className="field-help" style={{ marginTop: 20 }}>
          GST on a top-up is recorded separately and does not reduce the wallet
          credit. Cases billed at ₹0 do not incur a wallet charge.
        </p>
      </section>
      {modal && (
        <RecordModal
          title="Request a wallet top-up"
          fields={[
            {
              key: "amount",
              label: "Requested credit (₹)",
              kind: "money",
              required: true,
              help: "Enter the credit you would like added to your wallet.",
            },
            {
              key: "reason",
              label: "Reason",
              kind: "textarea",
              required: true,
              wide: true,
              help: "Up to 1,000 characters. Include a payment reference if available.",
            },
          ]}
          initial={{ amount: "", reason: "" }}
          onClose={() => setModal(false)}
          onSave={requestTopUp}
        />
      )}
    </AppShell>
  );
}
