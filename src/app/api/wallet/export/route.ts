import { paymentLabel } from "@/lib/credit";
import { NextRequest } from "next/server";
import { getSession } from "@/server/auth/session";
import { statement, csvCell } from "@/server/wallet/statement";
import { fail } from "@/server/http";
import { PublicError } from "@/server/http-error";
import { formatINR } from "@/lib/money";
import { marketingConfig } from "@/lib/marketing-config";
export async function GET(req: NextRequest) {
  try {
    const ctx = await getSession();
    if (!ctx) throw new PublicError("Sign in to continue", 401);
    const wallet = req.nextUrl.searchParams.get("wallet"),
      entry = req.nextUrl.searchParams.get("receipt");
    if (
      !wallet ||
      !/^[\da-f-]{36}$/i.test(wallet) ||
      (entry !== null && !/^[\da-f-]{36}$/i.test(entry))
    )
      throw new PublicError("Invalid wallet or receipt");
    const { rows, code, name, gst } = await statement(
      ctx.user.id,
      wallet,
      entry,
    );
    const headers = {
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    };
    const codeLabel = code.startsWith("LS-R") ? "Reseller ID" : "Customer ID";
    if (entry) {
      const row = rows[0];
      if (!row || row.amountPaise <= 0n)
        throw new PublicError("Credit receipt unavailable", 404);
      const fields = [
        ["Account", name],
        [codeLabel, code],
        ["Receipt", row.id],
        [
          "Date (IST)",
          row.createdAt.toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }),
        ],
        ["Recorded by", row.actorName || "System"],
        ["Payment mode", paymentLabel(row)],
        ["Reference", row.paymentReference || row.ref || "—"],
        ["Note", row.reason],
        ["Wallet credit", formatINR(row.amountPaise)],
        ["GST", formatINR(row.gstPaise)],
        [
          "Amount paid",
          formatINR(
            row.type === "credit" && row.paymentMode !== "Free credit"
              ? row.gstPaise + row.amountPaise
              : 0n,
          ),
        ],
      ];
      const escape = (v: string) =>
        v
          .replaceAll("&", "&amp;")
          .replaceAll("<", "&lt;")
          .replaceAll(">", "&gt;");
      return new Response(
        '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Wallet credit receipt</title><style>body{font:16px system-ui;max-width:42rem;margin:auto;padding:1rem;overflow-wrap:anywhere}dt{font-weight:bold}dd{margin:0 0 .8rem}button{min-height:44px}@media print{button{display:none}}</style><h1>Wallet credit receipt</h1><p>' +
          escape(gst.name || "Tech Guru IT Solutions") +
          "<br>" +
          escape(gst.address || marketingConfig.address) +
          "<br>" +
          escape(gst.gstin || "") +
          "</p><dl>" +
          fields
            .map(
              ([k, v]) =>
                "<dt>" + escape(k) + "</dt><dd>" + escape(v) + "</dd>",
            )
            .join("") +
          '</dl><button onclick="window.print()">Print receipt</button></html>',
        { headers: { ...headers, "Content-Type": "text/html; charset=utf-8" } },
      );
    }
    const data = [
      [
        codeLabel,
        "Account",
        "Date (IST)",
        "Movement",
        "Recorded by",
        "Payment mode",
        "Reference",
        "Note",
        "Amount (paise)",
        "GST (paise)",
        "Reseller margin (paise)",
      ],
      ...rows.map((r) => [
        code,
        name,
        r.createdAt.toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }),
        r.type,
        r.actorName || "System",
        paymentLabel(r),
        r.paymentReference || r.ref,
        r.reason,
        r.amountPaise,
        r.gstPaise,
        r.marginPaise,
      ]),
    ];
    return new Response(
      "\uFEFF" + data.map((r) => r.map(csvCell).join(",")).join("\r\n"),
      {
        headers: {
          ...headers,
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition":
            'attachment; filename="' + code + '-ledger.csv"',
        },
      },
    );
  } catch (e) {
    return fail(e);
  }
}
