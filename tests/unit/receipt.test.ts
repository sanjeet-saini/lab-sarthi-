import { expect, it } from "vitest";
import { renderReceiptHtml } from "../../src/server/print/receipt";

const data = {
  lab: { name: "Care Laboratory" },
  settings: { address: "Mathura", phone: "+91 9876543210", gstin: null },
  invoice: {
    number: "CL/26-27/000001",
    createdAt: new Date("2026-11-17T10:00:00+05:30"),
    subtotalPaise: 123450n,
    discountPaise: 0n,
    totalPaise: 123450n,
    paidPaise: 100000n,
    duePaise: 23450n,
  },
  patient: {
    name: "हेमंत <script>alert(1)</script>",
    ageDays: 11680,
    gender: "M",
    phone: "+91 9876543210",
  },
  items: [{ name: "Complete blood count", pricePaise: 123450n }],
  payments: [{ mode: "cash", amountPaise: 100000n }],
};

it("receipt escapes patient data while preserving Unicode and exact money", () => {
  const html = renderReceiptHtml(data, "a4");
  expect(html).toContain("हेमंत &lt;script&gt;");
  expect(html).not.toContain("<script>alert");
  expect(html).toContain("₹1,234.50");
  expect(html).toContain("₹234.50");
  expect(html).toContain("CL/26-27/000001");
});

it("receipt provides selectable A4 and 80 mm print layouts", () => {
  expect(renderReceiptHtml(data, "a4")).toContain("size:A4");
  expect(renderReceiptHtml(data, "80mm")).toContain("size:80mm");
});

it("configured patient Bill of Supply prints exempt SAC details without a GST surcharge", () => {
  const html = renderReceiptHtml(
    { ...data, settings: { ...data.settings, print: { billOfSupply: true } } },
    "a4",
  );
  expect(html).toContain("Bill of Supply");
  expect(html).toContain("SAC 999316");
  expect(html).toContain("Exempt");
  expect(html).not.toContain("18%");
  expect(html).toContain("₹1,234.50");
});

it("cancelled invoices are prominently marked while original payment history stays unchanged", () => {
  const html = renderReceiptHtml(
    { ...data, invoice: { ...data.invoice, status: "cancelled" } },
    "a4",
  );
  expect(html).toContain('class="cancelled-notice"');
  expect(html).toContain("Cancelled invoice");
  expect(html).toContain("Original billing and payment history");
  expect(html).toContain("₹1,234.50");
  expect(html).toContain("₹1,000.00");
  expect(html).toContain("₹234.50");
  expect(html).not.toContain("Refunded");
  expect(renderReceiptHtml(data, "a4")).not.toContain("Cancelled invoice");
});
