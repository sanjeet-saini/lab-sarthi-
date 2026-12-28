"use client";
import { WaPlatform } from "./wa-platform";
import { PlatformRoles, type RoleRow } from "./platform-roles";
import {
  hasPlatformPermission,
  type PlatformPermission,
} from "@/lib/platform-permissions";
import { captchaToken } from "@/lib/recaptcha";
import { useState } from "react";
import { Plus, Search, Building2 } from "lucide-react";
import { AppShell } from "./app-shell";
import { Actions, Modal, Notice, SearchSelect } from "./ui";
import { AppLink } from "./app-link";
import {
  paymentModes,
  creditGst,
  paymentLabel,
  resellerCreditMessage,
} from "@/lib/credit";
import {
  validateSellFloor,
  DEFAULT_PRICING_SLABS,
  type PricingSlab,
} from "@/lib/pricing";
import { formatINR, parsePaise } from "@/lib/money";
import {
  RecordModal,
  draftSlabs,
  parseDraftSlabs,
  type FormField,
} from "./record-form";
type Row = {
  id: string;
  customerCode?: string;
  resellerCode?: string;
  currentSlab?: string;
  buySlabs?: PricingSlab[];
  sellSlabs?: PricingSlab[];
  marginPaise?: string;
  partnerName?: string;
  partnerCode?: string;
  pricingPlan?: string;
  slabs?: PricingSlab[];
  address?: string;
  phone2?: string;
  gstin?: string;
  registration?: string;
  active?: boolean;
  labRole?: string;
  paymentMode?: string;
  paymentReference?: string;
  ref?: string;
  actorName?: string;
  walletId?: string;
  name?: string;
  email?: string;
  phone?: string;
  labId?: string;
  resellerId?: string;
  status?: string;
  trialEndsAt?: string;
  kind?: string;
  labName?: string;
  city?: string;
  branches?: number;
  expectedReports?: number;
  currentSoftware?: string;
  preferredTime?: string;
  platformRole?: string;
  customRoleId?: string;
  platformStatus?: string;
  perTestRatePaise?: string;
  lowBalancePaise?: string;
  invoicePrefix?: string;
  invoiceStart?: number;
  ownerType?: string;
  ownerId?: string;
  balancePaise?: string;
  type?: string;
  amountPaise?: string;
  gstPaise?: string;
  reason?: string;
  createdAt?: string;
  costPaise?: string;
  defaultRatePaise?: string;
  message?: string;
};
export type AdminData = {
  roles?: RoleRow[];
  audit?: {
    id: string;
    action: string;
    createdAt: string;
    userId?: string;
    details?: Record<string, unknown>;
  }[];
  earnings?: { reports: number; cost: string; margin: string };
  pricingSlabs?: PricingSlab[];
  adminCredit?: boolean;
  mayAdjust?: boolean;
  mayImpersonate?: boolean;
  companySso?: {
    labId: string;
    domain: string;
    status: string;
    issuer: string;
    clientId: string;
    revision: string;
  }[];
  labs: Row[];
  resellers: Row[];
  users: Row[];
  wallets: Row[];
  ledger: Row[];
  deleteRequests: Row[];
  enquiries: Row[];
  notifications?: Row[];
  settings: {
    defaultRatePaise: string;
    trialCreditPaise: string;
    gstDetails: Record<string, string>;
    resellerNegative?: boolean;
    adminCredit?: boolean;
    adminImpersonate?: boolean;
    smtpConfigured: boolean;
    ssoConfigured?: string[];
    ssoProviders?: string[];
  } | null;
};
const titles: Record<string, string> = {
  "reseller-pricing": "Reseller pricing",
  overview: "Platform overview",
  labs: "Labs",
  resellers: "Resellers",
  users: "Platform users",
  wallets: "Wallets",
  settings: "Platform settings",
  roles: "Roles",
  audit: "Audit log",
  "delete-requests": "Delete requests",
};
const rupees = (v?: string) => {
  const n = BigInt(v ?? 0);
  return `${n / 100n}.${(n % 100n).toString().padStart(2, "0")}`;
};
const SIGN_IN_NAMES: Record<string, string> = {
  google: "Google",
  microsoft: "Microsoft",
  zoho: "Zoho",
  company: "Company SSO (own staff)",
  captcha: "Security check",
};
export function AdminWorkspace({
  section,
  initialQuery = "",
  resellerFilter,
  data,
  user,
}: {
  section: string;
  initialQuery?: string;
  resellerFilter?: string;
  data: AdminData;
  user: { name: string; platformRole: string; platformGrants?: string[] };
}) {
  const [newPartners, setNewPartners] = useState<Row[]>([]);
  const partners = [...data.resellers, ...newPartners];
  const selectedReseller = data.resellers.find((r) => r.id === resellerFilter);
  const [query, setQuery] = useState(initialQuery);
  const [filter, setFilter] = useState("all");
  const [notice, setNotice] = useState("");
  const [modal, setModal] = useState<{
    title: string;
    action: string;
    fields: FormField[];
    initial?: Record<string, string>;
    id?: string;
  } | null>(null);
  const can = (p: PlatformPermission) => hasPlatformPermission(user, p);
  const roleOptions = [
    { id: "admin", name: "Admin" },
    { id: "super_admin", name: "Super Admin" },
    { id: "reseller", name: "Reseller" },
    ...(data.roles ?? []),
  ];
  const [roleFilter, setRoleFilter] = useState("all");
  const isSuper = user.platformRole === "super_admin";
  async function action(
    action: string,
    draft: Record<string, string> = {},
    id?: string,
  ) {
    const payload: Record<string, unknown> = { ...draft };
    if (action === "save-captcha")
      payload.captchaToken = await captchaToken(
        draft.siteKey.trim(),
        "settings_check",
      );
    if (
      action === "platform-user" &&
      draft.until &&
      new Date(draft.until + "T00:00:00+05:30") <= new Date()
    )
      throw new Error("Choose a future reactivation date");
    if (action === "edit-reseller" && isSuper)
      payload.buySlabs =
        draft.buyMode === "custom" ? parseDraftSlabs(draft.slabEditor) : null;
    if (action === "reseller-pricing") {
      const slabs = parseDraftSlabs(draft.slabEditor);
      const partner = data.resellers.find((r) => r.id === draft.resellerId);
      if (draft.kind !== "buy")
        validateSellFloor(slabs, partner?.buySlabs ?? standardSlabs);
      else if (partner?.sellSlabs) validateSellFloor(partner.sellSlabs, slabs);
      payload.slabs = slabs;
    }
    if (action === "create-lab" || action === "update-lab") {
      if (draft.pricingPlan === "custom" && user.platformRole !== "reseller")
        payload.slabs = parseDraftSlabs(draft.slabEditor ?? draftSlabs());
      delete payload.slabEditor;
      if (
        action === "update-lab" &&
        draft.resellerId !== undefined &&
        draft.resellerId !== draft.expectedResellerId
      ) {
        const next = partners.find((r) => r.id === draft.resellerId)?.name;
        if (
          !window.confirm(
            (next
              ? next + " will be able to see this lab and transfer credit."
              : "This lab will become a direct customer.") +
              " The previous reseller will lose access. The lab keeps its wallet balance. Continue?",
          )
        )
          throw new Error("Move cancelled");
      }
      if (!isSuper) delete payload.lowBalance;
      if (user.platformRole === "reseller" && action === "update-lab") {
        delete payload.resellerId;
        delete payload.expectedResellerId;
        if (draft.pricingPlan === "custom") delete payload.pricingPlan;
      }
    }
    if (action === "login-as") {
      id = draft.target;
      delete payload.target;
    }
    if (
      (action === "set-password" || action === "platform-password") &&
      (draft.password !== draft.confirm || draft.password.length < 12)
    )
      throw new Error(
        "Enter the same password twice, using at least 12 characters",
      );
    const response = await fetch("/api/admin", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action, id, ...payload }),
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error);
    if (result.redirect) {
      location.assign(result.redirect);
      return;
    }
    if (result.inviteDelivery === "pending")
      setNotice(
        action === "set-password" || action === "platform-password"
          ? "Password set. Previous sessions have ended. The email notice could not be delivered."
          : action === "send-reset" || action === "platform-reset"
            ? "The reset email could not be delivered. Check mail settings and send a fresh link."
            : "Saved. The invitation email could not be delivered. Check mail settings and resend the invitation.",
      );
    else location.reload();
  }
  function open(
    title: string,
    action: string,
    fields: FormField[],
    initial?: Record<string, string>,
    id?: string,
  ) {
    setModal({
      title,
      action,
      fields,
      initial: ["top-up", "transfer", "adjust"].includes(action)
        ? { ...initial, requestId: crypto.randomUUID() }
        : initial,
      id,
    });
  }
  const resellerOptions = [
    { id: "", name: "None — direct customer" },
    ...partners.map((r) => ({
      id: r.id,
      name: r.name ?? "",
      phone: r.phone,
      email: r.email,
    })),
  ];
  const resellerFields: FormField[] = [
    { key: "name", label: "Name", required: true },
    { key: "email", label: "Email", kind: "email", required: true },
    { key: "phone", label: "Mobile", kind: "phone" },
  ];
  const createRelated = {
    title: "Add a reseller",
    fields: resellerFields,
    save: async (values: Record<string, string>) => {
      const response = await fetch("/api/admin", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "create-reseller", ...values }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      setNewPartners((previous) => [...previous, result]);
      if (result.inviteDelivery === "pending")
        setNotice(
          "Reseller saved. The invitation email could not be delivered.",
        );
      return {
        id: result.id,
        name: result.name,
        email: result.email,
        phone: result.phone,
      };
    },
  };
  const isReseller = user.platformRole === "reseller";
  const standardSlabs = data.pricingSlabs ?? DEFAULT_PRICING_SLABS;
  const standardRates = standardSlabs
    .map((s) => `${s.name} ${formatINR(s.ratePaise).replace(/\.00$/, "")}`)
    .join(" / ");
  const planFields: FormField[] = [
    {
      key: "pricingPlan",
      label: "Pricing plan",
      kind: "select",
      required: true,
      options: [
        {
          id: "standard",
          name: `Standard volume plan (${standardRates} — automatic)`,
        },
        { id: "reseller", name: "Reseller’s plan" },
        ...(!isReseller ? [{ id: "custom", name: "Custom rates" }] : []),
      ],
    },
    {
      key: "slabEditor",
      label: "Custom rates",
      kind: "slabs",
      wide: true,
      when: (d) => d.pricingPlan === "custom" && !isReseller,
    },
  ];
  const labFields: FormField[] = [
    { key: "name", label: "Lab name", required: true },
    { key: "ownerEmail", label: "Owner email", kind: "email", required: true },
    {
      key: "resellerId",
      label: "Reseller",
      kind: "select",
      options: resellerOptions,
      createRelated,
    },
    ...planFields,
    { key: "invoicePrefix", label: "Invoice prefix" },
    ...(isSuper
      ? [
          {
            key: "trialCredit",
            label: "Trial credit (₹)",
            kind: "money" as const,
          },
        ]
      : []),
  ];
  function createLab() {
    open(
      "Create a lab",
      "create-lab",
      isReseller ? labFields.filter((f) => f.key !== "resellerId") : labFields,
      {
        ...(isSuper
          ? {
              trialCredit: rupees(data.settings?.trialCreditPaise),
            }
          : {}),
        pricingPlan: "standard",
        resellerId:
          selectedReseller?.id ??
          (isReseller ? (data.resellers[0]?.id ?? "") : ""),
        slabEditor: draftSlabs(standardSlabs),
        invoicePrefix: "LAB",
      },
    );
  }
  const rawRows =
    section === "labs"
      ? data.labs
      : section === "resellers"
        ? data.resellers
        : section === "users"
          ? data.users
          : section === "wallets"
            ? data.wallets
            : section === "delete-requests"
              ? data.deleteRequests
              : data.labs;
  const rows = rawRows.filter(
    (r) =>
      (section !== "users" ||
        ((roleFilter === "all" ||
          (r.customRoleId ?? r.platformRole) === roleFilter) &&
          (filter === "all" || r.platformStatus === filter))) &&
      JSON.stringify(r).toLowerCase().includes(query.toLowerCase()) &&
      (!["labs", "overview", "delete-requests"].includes(section) ||
        filter === "all" ||
        r.status === filter),
  );
  const walletTotal = data.wallets.reduce(
    (sum, w) => sum + BigInt(w.balancePaise ?? 0),
    0n,
  );
  const ownerName = (id?: string) =>
    data.labs.find((x) => x.id === id)?.name ??
    data.resellers.find((x) => x.id === id)?.name ??
    id ??
    "—";
  const stats = (
    <div className="cards">
      <div className="stat-card accent">
        <span className="stat-title">Active laboratories</span>
        <strong>
          {data.labs
            .filter((l) => l.status === "active")
            .length.toString()
            .padStart(2, "0")}
        </strong>
        <small>Connected on Lab Sarthi</small>
      </div>
      <div className="stat-card">
        <span className="stat-title">Wallet balance</span>
        <strong>{formatINR(walletTotal)}</strong>
        <small>Across your network</small>
      </div>
      <div className="stat-card">
        <span className="stat-title">Reseller partners</span>
        <strong>{data.resellers.length.toString().padStart(2, "0")}</strong>
        <small>Growing together</small>
      </div>
      <div className="stat-card">
        <span className="stat-title">Pending requests</span>
        <strong>
          {data.deleteRequests
            .filter((x) => x.status === "pending")
            .length.toString()
            .padStart(2, "0")}
        </strong>
        <small>Awaiting an approval</small>
      </div>
    </div>
  );
  const walletFor = (id?: string) => data.wallets.find((w) => w.ownerId === id);
  const ownWallet = isReseller ? walletFor(data.resellers[0]?.id) : undefined;
  const accountCode = (r: Row) => r.customerCode ?? r.resellerCode ?? "";
  function credit(r: Row, ownerType: string) {
    const transfer = isReseller && ownerType === "lab";
    open(
      "Add credit · " + (r.name ?? ownerName(r.ownerId)),
      transfer ? "transfer" : "top-up",
      [
        { key: "amount", label: "Amount (₹)", kind: "money", required: true },
        ...(!transfer
          ? [
              {
                key: "mode",
                label: "Payment mode",
                kind: "select" as const,
                required: true,
                options: paymentModes.map((id) => ({ id, name: id })),
              },
              { key: "reference", label: "Reference number" },
              { key: "reason", label: "Note", kind: "textarea" as const },
            ]
          : []),
      ],
      {
        ownerType,
        ownerId: r.id,
        labId: r.id,
        resellerId: r.resellerId ?? "",
        mode: "Cash",
      },
    );
  }
  function creditActions(row: Row, ownerType: string) {
    const partner =
      ownerType === "lab" &&
      !isReseller &&
      row.resellerId &&
      (data.resellers.find((r) => r.id === row.resellerId) ?? {
        id: row.resellerId,
        name: row.partnerName,
        resellerCode: row.partnerCode,
      });
    if (partner) {
      const account = data.users.find(
        (u) =>
          u.active &&
          u.platformRole === "reseller" &&
          u.resellerId === partner.id,
      );
      return [
        {
          label: resellerCreditMessage(
            partner.name ?? "",
            partner.resellerCode ?? "",
          ),
          disabled: true,
          onClick: () => {},
        },
        {
          label: "Login as reseller",
          disabled: !data.mayImpersonate || !account,
          onClick: () =>
            account &&
            action("login-as", { target: account.id }).catch((e) =>
              setNotice(e.message),
            ),
        },
      ];
    }
    return data.adminCredit || (isReseller && ownerType === "lab")
      ? [{ label: "Add credit", onClick: () => credit(row, ownerType) }]
      : [];
  }
  const accountActions = (r: Row, ownerType: string) => {
    const members = data.users.filter((u) =>
      ownerType === "lab"
        ? u.labId === r.id
        : u.platformRole === "reseller" && u.resellerId === r.id,
    );
    const active = members.filter((u) => u.active);
    const target = active.find((u) => u.labRole === "owner") ?? active[0];
    return [
      ...creditActions(r, ownerType),
      ...(data.mayAdjust
        ? [adjustAction({ ...r, ownerType, ownerId: r.id })]
        : []),
      ...(data.mayImpersonate && target
        ? [
            {
              label:
                ownerType === "lab"
                  ? "Login as lab owner"
                  : "Login as reseller",
              onClick: () =>
                open(
                  "Login as",
                  "login-as",
                  [
                    {
                      key: "target",
                      label: "Active user",
                      kind: "select",
                      required: true,
                      options: active.map((u) => ({
                        id: u.id,
                        name: u.name || u.email || "",
                        email: u.email,
                        phone: u.phone,
                        detail: r.name,
                      })),
                    },
                  ],
                  { target: target.id },
                ),
            },
          ]
        : []),
      ...(!isReseller
        ? [
            {
              label: "Users",
              onClick: () => setMembers({ title: r.name ?? "", rows: members }),
            },
          ]
        : []),
    ];
  };
  const [members, setMembers] = useState<{ title: string; rows: Row[] } | null>(
    null,
  );
  function userActions(r: Row, platform = false) {
    return [
      {
        label: "Set new password",
        onClick: () =>
          open(
            "Set new password",
            platform ? "platform-password" : "set-password",
            [
              {
                key: "password",
                label: "New password (12–256 characters)",
                kind: "password",
                required: true,
              },
              {
                key: "confirm",
                label: "Repeat password",
                kind: "password",
                required: true,
              },
              {
                key: "change",
                label: "Ask user to change at next login",
                kind: "select",
                options: yesNo,
              },
            ],
            { change: "true" },
            r.id,
          ),
      },
      ...[
        ["Send reset link", platform ? "platform-reset" : "send-reset"],
        [
          "Resend invite",
          platform
            ? "resend-invite"
            : r.labId
              ? "resend-lab-invite"
              : "resend-reseller-invite",
        ],
      ].map(([label, key]) => ({
        label,
        onClick: () => action(key, {}, r.id).catch((e) => setNotice(e.message)),
      })),
    ];
  }
  const adjustAction = (r: Row) => ({
    label: "Adjust balance",
    onClick: () =>
      open(
        "Adjust balance",
        "adjust",
        [
          { key: "amount", label: "Amount (₹)", kind: "money", required: true },
          {
            key: "direction",
            label: "Direction",
            kind: "select",
            options: [
              { id: "credit", name: "Credit" },
              { id: "debit", name: "Debit" },
            ],
          },
          { key: "reason", label: "Reason", required: true },
        ],
        {
          ownerType: r.ownerType ?? "lab",
          ownerId: r.ownerId ?? r.id,
          direction: "credit",
        },
      ),
  });
  const yesNo = [
    { id: "true", name: "Yes" },
    { id: "false", name: "No" },
  ];
  function partnerPlan(partner: Row, kind: "buy" | "sell" | "lab", lab?: Row) {
    const saved =
      (lab?.slabs?.length ? lab.slabs : undefined) ??
      (kind === "buy" ? partner.buySlabs : partner.sellSlabs) ??
      partner.buySlabs ??
      standardSlabs;
    open(
      kind === "buy"
        ? "Edit reseller buy rates"
        : kind === "sell"
          ? "Edit default selling rates"
          : "Edit lab selling rates",
      "reseller-pricing",
      [
        {
          key: "slabEditor",
          label: "Monthly report rates",
          kind: "slabs",
          wide: true,
        },
      ],
      {
        resellerId: partner.id,
        kind,
        labId: lab?.id ?? "",
        slabEditor: draftSlabs(saved),
      },
    );
  }
  function rowActions(r: Row) {
    if (section === "wallets")
      return [
        {
          label: "View ledger",
          onClick: () => {
            setFilter(r.id);
            setNotice(`Ledger for ${ownerName(r.ownerId)} shown below`);
          },
        },
        ...creditActions(
          data.labs.find(
            (lab) => r.ownerType === "lab" && lab.id === r.ownerId,
          ) ?? { ...r, id: r.ownerId! },
          r.ownerType!,
        ),
        {
          label: "Download ledger CSV",
          href: "/api/wallet/export?wallet=" + r.id,
        },
        ...(data.mayAdjust ? [adjustAction(r)] : []),
        ...(r.ownerType === "reseller" && isReseller
          ? [
              {
                label: "Transfer to a lab",
                onClick: () =>
                  open(
                    "Transfer credit to lab",
                    "transfer",
                    [
                      {
                        key: "labId",
                        label: "Lab",
                        kind: "select",
                        required: true,
                        options: data.labs
                          .filter((l) => l.resellerId === r.ownerId)
                          .map((l) => ({ id: l.id, name: l.name ?? "" })),
                      },
                      {
                        key: "amount",
                        label: "Credit (₹)",
                        kind: "money",
                        required: true,
                      },
                    ],
                    { resellerId: r.ownerId ?? "" },
                  ),
              },
            ]
          : []),
      ];
    if (section === "delete-requests")
      return [
        {
          label: "Approve suspension",
          disabled: !can("labs.suspend") || r.status !== "pending",
          onClick: () =>
            open(
              "Approve lab suspension",
              "approve-delete",
              [
                {
                  key: "confirmation",
                  label: "Type SUSPEND to confirm",
                  required: true,
                },
              ],
              {},
              r.id,
            ),
        },
      ];
    if (section === "users") {
      if (!can("platform-users.manage") || r.platformStatus === "deleted")
        return [];
      const change = (
        operation: string,
        fields: FormField[],
        initial: Record<string, string> = {},
      ) =>
        open(
          operation + " platform user",
          "platform-user",
          fields,
          { operation, ...initial },
          r.id,
        );
      return [
        {
          label: "Edit",
          onClick: () =>
            change(
              "edit",
              [
                { key: "name", label: "Name", required: true },
                { key: "email", label: "Email", kind: "email", required: true },
                { key: "phone", label: "Mobile", kind: "phone" },
                {
                  key: "role",
                  label: "Role",
                  kind: "select",
                  options: roleOptions,
                  required: true,
                },
              ],
              {
                name: r.name ?? "",
                email: r.email ?? "",
                phone: r.phone ?? "",
                role: r.customRoleId ?? r.platformRole ?? "",
              },
            ),
        },
        {
          label: "Suspend",
          onClick: () =>
            change("suspend", [
              { key: "reason", label: "Reason", required: true },
              {
                key: "until",
                label: "Reactivate on (IST, optional)",
                kind: "date",
              },
            ]),
        },
        { label: "Disable", onClick: () => change("disable", []) },
        { label: "Enable / Reactivate", onClick: () => change("enable", []) },
        ...(isSuper
          ? [
              {
                label: "Delete",
                onClick: () =>
                  change("delete", [
                    {
                      key: "confirm",
                      label: "Type " + r.email + " to confirm",
                      required: true,
                    },
                  ]),
              },
            ]
          : []),
        ...(r.active
          ? [
              ...userActions(r, true),
              ...(can("platform-users.manage")
                ? [
                    {
                      label: "Login as",
                      onClick: () =>
                        action("login-as", { target: r.id }).catch((e) =>
                          setNotice(e.message),
                        ),
                    },
                  ]
                : []),
            ]
          : []),
      ];
    }
    if (section === "resellers")
      return [
        {
          label: "Account details",
          onClick: () =>
            open(
              "Reseller details",
              "details",
              [{ key: "resellerCode", label: "Reseller ID", readonly: true }],
              { resellerCode: r.resellerCode ?? "" },
            ),
        },
        ...(isSuper
          ? [
              { label: "Edit buy rates", onClick: () => partnerPlan(r, "buy") },
              {
                label: "Edit selling rates",
                onClick: () => partnerPlan(r, "sell"),
              },
            ]
          : []),
        ...(can("resellers.edit")
          ? [
              {
                label: "Edit reseller",
                onClick: () =>
                  open(
                    "Edit reseller",
                    "edit-reseller",
                    [
                      { key: "name", label: "Reseller name", required: true },
                      { key: "phone", label: "Mobile", kind: "phone" },
                      {
                        key: "resellerCode",
                        label: "Reseller ID",
                        readonly: true,
                      },
                      ...(isSuper
                        ? [
                            {
                              key: "buyMode",
                              label: "Buy rates",
                              kind: "select" as const,
                              options: [
                                {
                                  id: "standard",
                                  name: "Standard volume plan",
                                },
                                { id: "custom", name: "Custom buy rates" },
                              ],
                            },
                            {
                              key: "slabEditor",
                              label: "Monthly buy rates",
                              kind: "slabs" as const,
                              wide: true,
                              when: (d: Record<string, string>) =>
                                d.buyMode === "custom",
                            },
                          ]
                        : []),
                    ],
                    {
                      name: r.name ?? "",
                      phone: r.phone ?? "",
                      resellerCode: r.resellerCode ?? "",
                      buyMode: r.buySlabs ? "custom" : "standard",
                      slabEditor: draftSlabs(r.buySlabs ?? standardSlabs),
                    },
                    r.id,
                  ),
              },
            ]
          : []),
        ...accountActions(r, "reseller"),
        {
          label: "View labs",
          onClick: () => {
            location.assign(`/admin/labs?reseller=${r.id}`);
          },
        },
      ];
    return [
      ...(r.resellerId && can("pricing.edit")
        ? [
            {
              label: "Edit selling rates",
              onClick: () =>
                partnerPlan(
                  data.resellers.find((p) => p.id === r.resellerId)!,
                  "lab",
                  r,
                ),
            },
          ]
        : []),
      ...accountActions(r, "lab"),
      ...(r.status==="suspended" && (can("labs.reactivate")||can("labs.suspend"))?[{label:"Reactivate lab",onClick:()=>action("update-lab",{status:"active"},r.id).catch(e=>setNotice(e.message))}]:[]),
      ...(can("labs.suspend") && !can("labs.edit")
        ? [
            {
              label: "Change status",
              onClick: () =>
                open(
                  "Change lab status",
                  "update-lab",
                  [
                    {
                      key: "status",
                      label: "Status",
                      kind: "select",
                      options: [
                        { id: "active", name: "Active" },
                        { id: "suspended", name: "Suspended" },
                      ],
                    },
                  ],
                  { status: r.status ?? "active" },
                  r.id,
                ),
            },
          ]
        : []),
      {
        label: "Resend owner invitation",
        onClick: () =>
          action("resend-lab-invite", { labId: r.id }).catch((e) =>
            setNotice(e.message),
          ),
      },
      ...(can("labs.suspend") &&
      ["trial", "trial_expired"].includes(r.status ?? "")
        ? [
            {
              label: "Extend trial",
              onClick: () =>
                open(
                  "Extend trial",
                  "extend-trial",
                  [
                    {
                      key: "days",
                      label: "Additional days",
                      kind: "number" as const,
                      min: 1,
                      max: 365,
                      required: true,
                      help: "Extend access by 1 to 365 days. Previously expired credit is not restored.",
                    },
                  ],
                  {},
                  r.id,
                ),
            },
          ]
        : []),
      {
        label: "Edit lab",
        onClick: () =>
          open(
            "Edit lab",
            "update-lab",
            [
              { key: "name", label: "Lab name", required: true },
              { key: "customerCode", label: "Customer ID", readonly: true },
              ...(
                [
                  "city",
                  "address",
                  "phone",
                  "phone2",
                  "email",
                  "gstin",
                  "registration",
                ] as const
              ).map((key) => ({
                key,
                label: {
                  city: "City",
                  address: "Address",
                  phone: "Mobile",
                  phone2: "Alternate mobile",
                  email: "Email",
                  gstin: "GSTIN",
                  registration: "Registration",
                }[key],
                kind:
                  key === "email"
                    ? ("email" as const)
                    : key.startsWith("phone")
                      ? ("phone" as const)
                      : ("text" as const),
              })),
              ...(!isReseller
                ? [
                    {
                      key: "resellerId",
                      label: "Reseller",
                      kind: "select" as const,
                      options: resellerOptions,
                      createRelated,
                    },
                  ]
                : []),
              ...(can("labs.suspend")
                ? [
                    {
                      key: "status",
                      label: "Status",
                      kind: "select" as const,
                      options: [
                        ...new Set([
                          r.status || "active",
                          "active",
                          "suspended",
                        ]),
                      ].map((id) => ({ id, name: id })),
                    },
                  ]
                : []),
              ...(isReseller && r.pricingPlan === "custom"
                ? [
                    {
                      key: "pricingPlan",
                      label: "Pricing plan",
                      readonly: true,
                    },
                  ]
                : planFields),
              { key: "invoicePrefix", label: "Invoice prefix", required: true },
              {
                key: "invoiceStart",
                label: "Starting serial",
                kind: "number",
                min: 1,
                required: true,
              },
              ...(isSuper
                ? [
                    {
                      key: "lowBalance",
                      label: "Low-balance alert (₹)",
                      kind: "money" as const,
                    },
                  ]
                : []),
            ],
            {
              ...Object.fromEntries(
                [
                  "city",
                  "address",
                  "phone",
                  "phone2",
                  "email",
                  "gstin",
                  "registration",
                  "customerCode",
                ].map((k) => [k, String(r[k as keyof Row] ?? "")]),
              ),
              resellerId: r.resellerId ?? "",
              expectedResellerId: r.resellerId ?? "",
              ...(can("labs.suspend") ? { status: r.status ?? "active" } : {}),
              pricingPlan: r.pricingPlan ?? "standard",
              slabEditor: draftSlabs(r.slabs?.length ? r.slabs : standardSlabs),
              name: r.name ?? "",
              invoicePrefix: r.invoicePrefix ?? "LAB",
              invoiceStart: String(r.invoiceStart ?? 1),
              lowBalance: rupees(r.lowBalancePaise),
            },
            r.id,
          ),
      },
      {
        label: "Request suspension",
        onClick: () =>
          open(
            "Request lab suspension",
            "request-delete",
            [
              {
                key: "reason",
                label: "Reason",
                kind: "textarea",
                required: true,
              },
            ],
            {},
            r.id,
          ),
      },
      ...(isSuper
        ? [
            {
              label: "Company SSO",
              disabled: !data.companySso?.some(
                (config) => config.labId === r.id,
              ),
              onClick: () => {
                const config = data.companySso?.find(
                  (config) => config.labId === r.id,
                );
                if (!config) return;
                open(
                  "Company SSO",
                  "approve-company-sso",
                  [
                    {
                      key: "domain",
                      label: "Company domain to approve",
                      required: true,
                      help: `${config.status === "approved" ? "Approved" : "Pending approval"}. Issuer ${config.issuer}. Client ID ${config.clientId}. Saving approves this configuration.`,
                    },
                  ],
                  { domain: config.domain, revision: config.revision },
                  r.id,
                );
              },
            },
          ]
        : []),
    ];
  }
  function creation() {
    if (user.platformRole === "reseller") {
      if (["overview", "labs"].includes(section)) createLab();
      return;
    }
    if (section === "users" && !can("platform-users.manage")) return;
    if (section === "resellers")
      open("Add a reseller", "create-reseller", resellerFields);
    else if (section === "users")
      open(
        "Invite platform user",
        "create-user",
        [
          { key: "name", label: "Name", required: true },
          { key: "email", label: "Email", kind: "email", required: true },
          { key: "phone", label: "Mobile", kind: "phone" },
          {
            key: "platformRole",
            label: "Role",
            kind: "select",
            required: true,
            options: roleOptions,
          },
          {
            key: "resellerId",
            label: "Reseller",
            kind: "select",
            options: resellerOptions,
            createRelated,
          },
        ],
        { platformRole: "admin" },
      );
    else createLab();
  }
  const settings = data.settings;
  return (
    <AppShell
      admin
      name={user.name}
      role={user.platformRole}
      title={titles[section] ?? titles.overview}
      section={section === "overview" ? "/admin" : `/admin/${section}`}
      subtitle="A clear view of your lab network, people and prepaid usage."
    >
      {isReseller && (
        <p>
          Reseller ID: {data.resellers[0]?.resellerCode} · Your balance:{" "}
          {formatINR(BigInt(ownWallet?.balancePaise ?? 0))}
        </p>
      )}
      <Notice message={notice} />
      {(section === "overview" || section === "wallets") && stats}
      {isReseller &&
        (section === "overview" || section === "reseller-pricing") &&
        data.earnings && (
          <section className="panel">
            <h2>This month</h2>
            <p>
              {data.earnings.reports} reports across {data.labs.length} labs
            </p>
            <p>
              Revenue{" "}
              {formatINR(
                BigInt(data.earnings.cost) + BigInt(data.earnings.margin),
              )}{" "}
              · Cost {formatINR(BigInt(data.earnings.cost))} · Margin{" "}
              {formatINR(BigInt(data.earnings.margin))}
            </p>
            <button onClick={() => partnerPlan(data.resellers[0], "sell")}>
              Edit default selling rates
            </button>
          </section>
        )}
      {section === "settings" && isSuper && <WaPlatform/>}
      {section === "settings" && can("roles.manage") && (
        <a className="button" href="/admin/roles">
          Manage platform roles
        </a>
      )}
      {section === "roles" ? (
        <PlatformRoles roles={data.roles ?? []} />
      ) : section === "audit" ? (
        <section className="panel" style={{ overflowWrap: "anywhere" }}>
          <h2>Audit log</h2>
          {data.audit?.map((r) => (
            <p key={r.id}>
              {new Date(r.createdAt).toLocaleString("en-IN")} · {r.action} ·{" "}
              {r.userId}
              <small>{JSON.stringify(r.details)}</small>
            </p>
          ))}
        </section>
      ) : section === "settings" && settings ? (
        <div className="stack">
          <section className="panel">
            <div className="section-heading">
              <div>
                <h2>Wallet defaults</h2>
                <p>
                  New labs receive the configured starting trial credit. Edit
                  report slabs in Pricing.
                </p>
              </div>
              <button
                disabled={!can("settings.edit")}
                onClick={() =>
                  open(
                    "Wallet defaults",
                    "save-settings",
                    [
                      {
                        key: "resellerNegative",
                        label: "Allow reseller negative balance",
                        kind: "select",
                        options: yesNo,
                      },
                      {
                        key: "adminCredit",
                        label: "Allow Admin to add credit",
                        kind: "select",
                        options: yesNo,
                      },
                      {
                        key: "adminImpersonate",
                        label: "Allow Admin to log in as a customer",
                        kind: "select",
                        options: yesNo,
                      },
                      {
                        key: "trialCredit",
                        label: "Trial credit (₹)",
                        kind: "money",
                        required: true,
                      },
                    ],
                    {
                      resellerNegative: String(
                        settings.resellerNegative ?? false,
                      ),
                      adminCredit: String(settings.adminCredit ?? true),
                      adminImpersonate: String(
                        settings.adminImpersonate ?? false,
                      ),
                      trialCredit: rupees(settings.trialCreditPaise),
                    },
                  )
                }
              >
                Edit defaults
              </button>
            </div>
            <div className="metrics-inline">
              <div>
                <strong>{formatINR(BigInt(settings.trialCreditPaise))}</strong>
                <span>Starting trial credit</span>
              </div>
            </div>
          </section>
          <section className="panel">
            <div className="section-heading">
              <div>
                <h2>Email delivery</h2>
                <p>
                  {settings.smtpConfigured
                    ? "Configured. Saved credentials stay private."
                    : "Configure email delivery for codes and invitations."}
                </p>
              </div>
              <button
                disabled={!can("settings.edit")}
                onClick={() =>
                  open(
                    "Email delivery",
                    "save-smtp",
                    [
                      { key: "host", label: "Mail server", required: true },
                      {
                        key: "port",
                        label: "Port",
                        kind: "number",
                        required: true,
                      },
                      {
                        key: "from",
                        label: "From email",
                        kind: "email",
                        required: true,
                      },
                      { key: "user", label: "Username" },
                      {
                        key: "password",
                        label: "Password",
                        kind: "password",
                        help: "Leave empty to keep saved password.",
                      },
                      {
                        key: "secure",
                        label: "Connection",
                        kind: "select",
                        options: [
                          { id: "false", name: "STARTTLS (587)" },
                          { id: "true", name: "TLS (465)" },
                        ],
                      },
                    ],
                    { port: "587", secure: "false" },
                  )
                }
              >
                Configure
              </button>
            </div>
          </section>
          <section className="panel">
            <div className="section-heading">
              <div>
                <h2>Sign-in methods</h2>
                <p>
                  A button appears on the sign-in page only after its keys are
                  saved here.
                </p>
              </div>
              <div className="toolbar">
              <button
                disabled={!can("settings.edit")}
                onClick={() =>
                  open(
                    "Sign-in provider",
                    "save-sso",
                    [
                      {
                        key: "provider",
                        label: "Provider",
                        kind: "select",
                        required: true,
                        options: [
                          "google",
                          "microsoft",
                          "zoho",
                          ...(isSuper ? ["company"] : []),
                        ].map((id) => ({
                          id,
                          name: SIGN_IN_NAMES[id],
                          detail: `Return address: ${location.origin}/auth/${id}/callback`,
                        })),
                      },
                      {
                        key: "domains",
                        label: "Staff email domains",
                        required: true,
                        when: (draft) => draft.provider === "company",
                        help: "Your own team only, separated by commas. Lab users can never sign in this way.",
                      },
                      {
                        key: "issuer",
                        label: "Issuer URL",
                        help: "Leave empty for the usual address of Google, Microsoft or Zoho India.",
                      },
                      { key: "clientId", label: "Client ID", required: true },
                      {
                        key: "clientSecret",
                        label: "Client secret",
                        kind: "password",
                        help: "Leave empty to keep saved secret.",
                      },
                    ],
                    { provider: "google" },
                  )
                }
              >
                Configure provider
              </button>
              <button
                disabled={!can("settings.edit")}
                onClick={() =>
                  open("Security check", "save-captcha", [
                    {
                      key: "siteKey",
                      label: "Site key",
                      required: true,
                      help: `Google reCAPTCHA v3 keys for ${location.hostname}. It never shows pictures or puzzles. The keys are tested before they are saved.`,
                    },
                    {
                      key: "secretKey",
                      label: "Secret key",
                      kind: "password",
                      help: "Leave empty to keep saved secret.",
                    },
                    {
                      key: "minScore",
                      label: "Minimum score",
                      required: true,
                      help: "From 0.1 to 0.9. Lower it if real users are refused.",
                    },
                  ], { minScore: "0.3" })
                }
              >
                Security check
              </button>
              {!!settings.ssoConfigured?.length && (
                <button
                  disabled={!can("settings.edit")}
                  onClick={() =>
                    open("Turn off a sign-in method", "remove-sign-in", [
                      {
                        key: "method",
                        label: "Method",
                        kind: "select",
                        required: true,
                        help: "Its saved keys are removed. Email codes and passwords keep working.",
                        options: settings.ssoConfigured!.map((id) => ({
                          id,
                          name: SIGN_IN_NAMES[id] ?? id,
                        })),
                      },
                    ])
                  }
                >
                  Turn off
                </button>
              )}
              </div>
            </div>
            <p className="muted">
              {(settings.ssoConfigured ?? settings.ssoProviders ?? [])
                .map((id) => SIGN_IN_NAMES[id] ?? id)
                .join(", ") || "No providers configured"}
            </p>
          </section>
          <section className="panel">
            <div className="section-heading">
              <div>
                <h2>Business details</h2>
                <p>Tax registration details for wallet records.</p>
              </div>
              <button
                disabled={!can("settings.edit")}
                onClick={() =>
                  open(
                    "Business details",
                    "save-gst",
                    [
                      { key: "name", label: "Business name" },
                      { key: "gstin", label: "GSTIN" },
                      { key: "state", label: "State" },
                      { key: "address", label: "Address", kind: "textarea" },
                    ],
                    settings.gstDetails,
                  )
                }
              >
                Edit details
              </button>
            </div>
          </section>
        </div>
      ) : (
        <section className="panel">
          <div className="section-heading">
            <div>
              <h2>
                {section === "overview"
                  ? "Your lab network"
                  : (titles[section] ?? "Labs")}
              </h2>
              <p>{rows.length} records · one connected workspace</p>
            </div>
            {((["overview", "labs"].includes(section) && can("labs.create")) ||
              (section === "resellers" && can("resellers.create")) ||
              (section === "users" && can("platform-users.manage"))) && (
              <button className="primary" onClick={creation}>
                <Plus size={16} />
                {section === "resellers"
                  ? "Add reseller"
                  : section === "users"
                    ? "Invite user"
                    : selectedReseller
                      ? "Create lab for this reseller"
                      : "Create lab"}
              </button>
            )}
          </div>
          <div className="toolbar">
            {section === "users" && (
              <>
                <SearchSelect
                  label="Role"
                  value={roleFilter}
                  options={[{ id: "all", name: "All roles" }, ...roleOptions]}
                  onChange={setRoleFilter}
                />
                <SearchSelect
                  label="Status"
                  value={filter}
                  options={[
                    "all",
                    "active",
                    "suspended",
                    "disabled",
                    "deleted",
                  ].map((id) => ({ id, name: id }))}
                  onChange={setFilter}
                />
              </>
            )}
            {section === "labs" && user.platformRole !== "reseller" && (
              <SearchSelect
                label="Reseller"
                value={resellerFilter || "all"}
                options={[
                  { id: "all", name: "All labs" },
                  { id: "direct", name: "Direct customers" },
                  ...data.resellers.map((r) => ({
                    id: r.id,
                    name: r.name ?? "",
                  })),
                ]}
                onChange={(id) =>
                  location.assign(
                    id === "all"
                      ? "/admin/labs"
                      : `/admin/labs?reseller=${encodeURIComponent(id)}`,
                  )
                }
              />
            )}
            {resellerFilter && (
              <a
                className="chip"
                href="/admin/labs"
                aria-label="Clear reseller filter"
              >
                Reseller: {selectedReseller?.name ?? "Direct customers"} ×
              </a>
            )}
            <div className="search-input">
              <Search size={16} />
              <input
                placeholder="Search name, email or mobile…"
                aria-label="Search records"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </div>
            {["labs", "overview", "delete-requests"].includes(section) && (
              <SearchSelect
                label="Status"
                value={filter}
                onChange={setFilter}
                options={[
                  { id: "all", name: "All statuses" },
                  { id: "active", name: "Active" },
                  { id: "suspended", name: "Suspended" },
                  { id: "trial", name: "Trial" },
                  { id: "trial_expired", name: "Trial expired" },
                  ...(section === "delete-requests"
                    ? [{ id: "pending", name: "Pending" }]
                    : []),
                ]}
              />
            )}
          </div>
          {rows.length ? (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>
                      {section === "wallets"
                        ? "Wallet owner"
                        : section === "delete-requests"
                          ? "Lab"
                          : "Name"}
                    </th>
                    <th>
                      {section === "wallets"
                        ? "Type"
                        : ["labs", "overview"].includes(section)
                          ? "City"
                          : "Details"}
                    </th>
                    <th>{section === "wallets" ? "Balance" : "Status"}</th>
                    {["overview", "labs", "resellers"].includes(section) && (
                      <>
                        <th>
                          {section === "resellers"
                            ? "Reseller ID"
                            : "Customer ID"}
                        </th>
                        <th>{section === "resellers" ? "Balance" : "Plan"}</th>
                      </>
                    )}
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id}>
                      <td>
                        <strong>
                          {section === "wallets"
                            ? (r.name ?? ownerName(r.ownerId))
                            : section === "delete-requests"
                              ? ownerName(r.labId)
                              : (r.name ?? r.email)}
                        </strong>
                        <small>{r.email ?? r.phone}</small>
                      </td>
                      <td>
                        {section === "wallets"
                          ? r.ownerType
                          : section === "delete-requests"
                            ? r.reason
                            : section === "labs" || section === "overview"
                              ? r.city || "—"
                              : (roleOptions.find(
                                  (x) =>
                                    x.id === (r.customRoleId ?? r.platformRole),
                                )?.name ??
                                r.phone ??
                                "—")}
                      </td>
                      <td>
                        <span
                          className={`badge ${r.status === "suspended" ? "danger" : ""}`}
                        >
                          {section === "wallets"
                            ? formatINR(BigInt(r.balancePaise ?? 0))
                            : section === "users"
                              ? r.platformStatus
                              : ({
                                  trial: "Trial",
                                  trial_expired: "Trial expired",
                                  active: "Active",
                                  suspended: "Suspended",
                                }[r.status ?? "active"] ?? r.status)}
                        </span>
                        {r.trialEndsAt &&
                          ["trial", "trial_expired"].includes(
                            r.status ?? "",
                          ) && (
                            <small>
                              {Math.max(
                                0,
                                Math.ceil(
                                  (Date.parse(r.trialEndsAt) - Date.now()) /
                                    86400000,
                                ),
                              )}{" "}
                              days left
                            </small>
                          )}
                      </td>
                      {["overview", "labs", "resellers"].includes(section) && (
                        <>
                          <td>{accountCode(r)}</td>
                          <td>
                            {section === "resellers"
                              ? formatINR(
                                  BigInt(walletFor(r.id)?.balancePaise ?? 0),
                                )
                              : r.resellerId && r.pricingPlan !== "custom"
                                ? "Reseller: " + ownerName(r.resellerId)
                                : r.pricingPlan === "custom"
                                  ? "Custom"
                                  : "Standard · " +
                                    (r.currentSlab ?? "Starter") +
                                    " this month"}
                          </td>
                        </>
                      )}
                      <td>
                        <Actions
                          items={rowActions(r).filter((item) => {
                            const permission: Record<
                              string,
                              PlatformPermission
                            > = {
                              "Edit lab": "labs.edit",
                              "Request suspension": "labs.delete-request",
                              "Resend owner invitation": "labs.edit",
                              "Login as lab owner": "labs.login-as",
                              "Login as reseller": "resellers.login-as",
                              "View ledger": "wallets.view",
                              "View labs": "labs.view",
                              "Download ledger CSV": "wallets.view",
                              "Edit selling rates": "pricing.edit",
                            };
                            return (
                              !permission[item.label] ||
                              can(permission[item.label])
                            );
                          })}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="empty-state">
              <Building2
                size={30}
                style={{ margin: "0 auto 15px", opacity: 0.45 }}
              />
              <h3>
                {section === "delete-requests"
                  ? "All caught up"
                  : selectedReseller && !data.labs.length
                    ? "No labs under this reseller yet"
                    : "A new beginning"}
              </h3>
              <p>
                {section === "delete-requests"
                  ? "There are no requests to review."
                  : "Your records will appear here as your network grows."}
              </p>
            </div>
          )}
        </section>
      )}
      {section === "wallets" && (
        <section className="panel" style={{ marginTop: 22 }}>
          <h2>Immutable ledger</h2>
          {data.ledger.length ? (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Type</th>
                    <th>Amount</th>
                    <th>GST</th>
                    <th>Recorded by</th>
                    <th>Mode / reference</th>
                    <th>Actions</th>
                    <th>Reason</th>
                  </tr>
                </thead>
                <tbody>
                  {data.ledger
                    .filter(
                      (r: Row & { walletId?: string }) =>
                        filter === "all" || r.walletId === filter,
                    )
                    .map((r) => (
                      <tr key={r.id}>
                        <td>
                          {new Date(r.createdAt ?? "").toLocaleString("en-IN")}
                        </td>
                        <td>{r.type}</td>
                        <td>{formatINR(BigInt(r.amountPaise ?? 0))}</td>
                        <td>{formatINR(BigInt(r.gstPaise ?? 0))}</td>
                        <td>{r.actorName}</td>
                        <td>
                          {paymentLabel(r)}
                          <small>{r.paymentReference ?? r.ref}</small>
                        </td>
                        <td>
                          {BigInt(r.amountPaise ?? 0) > 0n && (
                            <Actions
                              items={[
                                {
                                  label: "Print receipt",
                                  href:
                                    "/api/print/wallet?wallet=" +
                                    r.walletId +
                                    "&receipt=" +
                                    r.id,
                                },
                              ]}
                            />
                          )}
                        </td>
                        <td>
                          {r.reason}
                          {r.marginPaise != null && (
                            <small>
                              Earned {formatINR(BigInt(r.marginPaise))}
                            </small>
                          )}
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="muted">Wallet movements will appear here.</p>
          )}
        </section>
      )}
      {section === "overview" && isSuper && (
        <section className="panel" style={{ marginTop: 22 }}>
          <h2>Inbox</h2>
          {(data.notifications ?? []).map((r) => (
            <div className="inbox-row" key={r.id}>
              <div>
                <strong>{ownerName(r.labId)}</strong>
                <p>
                  {r.kind?.replaceAll("_", " ")} | {r.labName} | {r.city}
                </p>
                {r.branches != null && (
                  <p>
                    Branches: {r.branches}. Expected reports/month:{" "}
                    {r.expectedReports}. Current software: {r.currentSoftware}
                  </p>
                )}
                {r.preferredTime && (
                  <p>Preferred time (IST): {r.preferredTime}</p>
                )}
                <p>{r.message}</p>
              </div>
              <Actions
                items={[
                  {
                    label: "Add credit",
                    onClick: () => {
                      const lab = data.labs.find((l) => l.id === r.labId);
                      if (lab) credit(lab, "lab");
                    },
                  },
                ]}
              />
            </div>
          ))}
          {data.enquiries.map((r) => (
            <div className="inbox-row" key={r.id}>
              <div>
                <strong>{r.name}</strong>
                <p>
                  {r.email} · {r.phone}
                </p>
                <p>{r.message}</p>
              </div>
            </div>
          ))}
          {!(data.notifications?.length || data.enquiries.length) && (
            <p className="muted">
              New enquiries and wallet requests appear here.
            </p>
          )}
        </section>
      )}
      {members && !modal && (
        <Modal
          title={members.title + " users"}
          onClose={() => setMembers(null)}
        >
          {members.rows.map((u) => (
            <div className="inbox-row" key={u.id}>
              <span>
                {u.name} · {u.email}
              </span>
              <Actions items={userActions(u)} />
            </div>
          ))}
        </Modal>
      )}
      {modal && (
        <RecordModal
          title={modal.title}
          fields={modal.fields}
          initial={modal.initial}
          onClose={() => setModal(null)}
          preview={(draft) => {
            if (modal.action === "update-lab" && isSuper)
              return (
                <AppLink href={"/admin/pricing?lab=" + modal.id}>
                  Per-lab pricing overrides
                </AppLink>
              );
            if (!["transfer", "top-up"].includes(modal.action)) return null;
            const before = BigInt(
              walletFor(draft.ownerId || draft.labId)?.balancePaise ?? 0,
            );
            const amount = /^\d+(?:\.\d{1,2})?$/.test(draft.amount ?? "")
              ? parsePaise(draft.amount)
              : 0n;
            const gst = creditGst(amount, draft.mode);
            return (
              <p role="status">
                {modal.action === "top-up" && (
                  <>
                    GST {draft.mode === "Free credit" ? "0%" : "18%"}:{" "}
                    {formatINR(gst)} · Total:{" "}
                    {formatINR(
                      draft.mode === "Free credit" ? 0n : amount + gst,
                    )}
                    <br />
                  </>
                )}
                Balance before: {formatINR(before)} · After:{" "}
                {formatINR(before + amount)}
                {isReseller &&
                  amount > BigInt(ownWallet?.balancePaise ?? 0) && (
                    <strong> · Insufficient reseller balance</strong>
                  )}
              </p>
            );
          }}
          onSave={(draft) =>
            modal.action === "details"
              ? Promise.resolve()
              : action(modal.action, draft, modal.id)
          }
        />
      )}
    </AppShell>
  );
}
