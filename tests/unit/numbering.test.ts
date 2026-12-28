import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { randomUUID } from "node:crypto";
import { createTestDatabase, type TestDatabase } from "../helpers/pglite";
import { labs } from "../../src/server/db/schema";
import { withLab, withPlatform } from "../../src/server/db/tenant";
import { nextInvoiceNumber } from "../../src/server/billing/numbering";

describe("invoice numbering", () => {
  let database: TestDatabase;
  beforeAll(async () => {
    database = await createTestDatabase();
  });
  afterAll(async () => {
    await database?.close();
  });

  async function lab(start = 1) {
    const id = randomUUID();
    await withPlatform((tx) =>
      tx
        .insert(labs)
        .values({
          id,
          name: "Numbering Lab",
          invoicePrefix: "DPL",
          invoiceStart: start,
        }),
    );
    return id;
  }

  it("nextInvoiceNumber FY rollover", async () => {
    const id = await lab();
    expect(
      await withLab(id, (tx) =>
        nextInvoiceNumber(tx, id, new Date("2026-03-31T12:00:00+05:30")),
      ),
    ).toBe("DPL/25-26/000001");
    expect(
      await withLab(id, (tx) =>
        nextInvoiceNumber(tx, id, new Date("2026-03-31T23:59:59+05:30")),
      ),
    ).toBe("DPL/25-26/000002");
    expect(
      await withLab(id, (tx) =>
        nextInvoiceNumber(tx, id, new Date("2026-04-01T00:00:00+05:30")),
      ),
    ).toBe("DPL/26-27/000001");
  });

  it("start number honoured", async () => {
    const id = await lab(125);
    expect(
      await withLab(id, (tx) =>
        nextInvoiceNumber(tx, id, new Date("2026-11-17T10:00:00+05:30")),
      ),
    ).toBe("DPL/26-27/000125");
    expect(
      await withLab(id, (tx) =>
        nextInvoiceNumber(tx, id, new Date("2026-11-17T10:00:00+05:30")),
      ),
    ).toBe("DPL/26-27/000126");
  });

  it("parallel requests get distinct serials", async () => {
    const id = await lab();
    const date = new Date("2026-11-17T10:00:00+05:30");
    const numbers = await Promise.all([
      withLab(id, (tx) => nextInvoiceNumber(tx, id, date)),
      withLab(id, (tx) => nextInvoiceNumber(tx, id, date)),
    ]);
    expect(new Set(numbers).size).toBe(2);
  });

  it("configured legacy start does not prevent the next FY restarting at one", async () => {
    const id = await lab(125);
    expect(
      await withLab(id, (tx) =>
        nextInvoiceNumber(tx, id, new Date("2026-03-31T12:00:00+05:30")),
      ),
    ).toBe("DPL/25-26/000125");
    expect(
      await withLab(id, (tx) =>
        nextInvoiceNumber(tx, id, new Date("2026-04-01T12:00:00+05:30")),
      ),
    ).toBe("DPL/26-27/000001");
  });

  it("refuses a counter request for a different tenant", async () => {
    const a = await lab();
    const b = await lab();
    await expect(
      withLab(a, (tx) => nextInvoiceNumber(tx, b, new Date())),
    ).rejects.toThrow();
  });
});
