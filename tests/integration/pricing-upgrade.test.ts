import { PGlite } from "@electric-sql/pglite";
import { readFile, readdir } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";

it("upgrades historical charges without rewriting ledger or item amounts and seeds IST volume", async () => {
  const pg = new PGlite();
  const directory = "src/server/db/migrations";
  try {
    for (const file of (await readdir(directory))
      .filter((f) => /^000[1-8]_/.test(f))
      .sort())
      await pg.exec(await readFile(join(directory, file), "utf8"));
    await pg.exec(`
      INSERT INTO labs(id,name) VALUES('90000000-0000-4000-8000-000000000001','Upgrade fixture');
      INSERT INTO users(id,lab_id,email,lab_role) VALUES('90000000-0000-4000-8000-000000000002','90000000-0000-4000-8000-000000000001','upgrade@example.in','owner');
      INSERT INTO patients(id,lab_id,name,gender,age_days) VALUES('90000000-0000-4000-8000-000000000003','90000000-0000-4000-8000-000000000001','Historical patient','M',10000);
      INSERT INTO wallets(id,lab_id,owner_type,owner_id,balance_paise) VALUES('90000000-0000-4000-8000-000000000004','90000000-0000-4000-8000-000000000001','lab','90000000-0000-4000-8000-000000000001',9500);
      INSERT INTO invoices(id,lab_id,patient_id,number,idempotency_key,subtotal_paise,total_paise,due_paise,created_at) VALUES('90000000-0000-4000-8000-000000000005','90000000-0000-4000-8000-000000000001','90000000-0000-4000-8000-000000000003','OLD/1','old-key',10000,10000,10000,'2026-11-30T18:30:00Z');
      INSERT INTO wallet_ledger(lab_id,wallet_id,type,amount_paise,ref,reason,user_id) VALUES('90000000-0000-4000-8000-000000000001','90000000-0000-4000-8000-000000000004','debit',-500,'90000000-0000-4000-8000-000000000005:charge:initial','Historical test charge','90000000-0000-4000-8000-000000000002');
      INSERT INTO tests(id,lab_id,name,code,sample_type,price_paise) VALUES('90000000-0000-4000-8000-000000000006','90000000-0000-4000-8000-000000000001','Historical test','OLD','Serum',10000);
      INSERT INTO invoice_items(lab_id,invoice_id,test_id,name,sample_type,price_paise,charged_paise) VALUES('90000000-0000-4000-8000-000000000001','90000000-0000-4000-8000-000000000005','90000000-0000-4000-8000-000000000006','Historical test','Serum',10000,500);
    `);
    const oldLedger = (
      await pg.query<Record<string, unknown>>("SELECT * FROM wallet_ledger")
    ).rows[0];
    const migration = await readFile(
      join(directory, "0009_report_pricing.sql"),
      "utf8",
    );
    await pg.exec(migration);
    const upgradedLedger = (
      await pg.query<Record<string, unknown>>("SELECT * FROM wallet_ledger")
    ).rows[0];
    for (const [key, value] of Object.entries(oldLedger))
      expect(upgradedLedger[key]).toEqual(value);
    expect(
      (
        await pg.query<{ billing_model: string }>(
          "SELECT billing_model FROM invoices",
        )
      ).rows[0].billing_model,
    ).toBe("legacy_test");
    expect(
      String(
        (
          await pg.query<{ charged_paise: string }>(
            "SELECT charged_paise FROM invoice_items",
          )
        ).rows[0].charged_paise,
      ),
    ).toBe("500");
    expect((await pg.query("SELECT key,value FROM counters")).rows).toEqual([
      { key: "report-month:2026-12", value: 1 },
    ]);
    await pg.exec(migration);
    expect((await pg.query("SELECT key,value FROM counters")).rows).toEqual([
      { key: "report-month:2026-12", value: 1 },
    ]);
    expect((await pg.query("SELECT * FROM pricing_slabs")).rows).toHaveLength(
      5,
    );
    // A free case counted by the preceding release must disappear from volume,
    // while the immutable historical charge and negotiated override survive.
    await pg.exec(`
      INSERT INTO invoices(lab_id,patient_id,number,idempotency_key,billing_model,pricing_month,report_number,created_at)
      VALUES('90000000-0000-4000-8000-000000000001','90000000-0000-4000-8000-000000000003','FREE/1','free-upgrade','report','2026-12',2,'2026-12-01T00:00:00Z');
      INSERT INTO invoices(id,lab_id,patient_id,number,idempotency_key,billing_model,created_at)
      VALUES('90000000-0000-4000-8000-000000000007','90000000-0000-4000-8000-000000000001','90000000-0000-4000-8000-000000000003','LEGACY-FREE/1','legacy-free-upgrade','legacy_test','2026-12-01T00:00:00Z');
      INSERT INTO wallet_ledger(lab_id,wallet_id,type,amount_paise,ref,reason,user_id)
      VALUES('90000000-0000-4000-8000-000000000001','90000000-0000-4000-8000-000000000004','debit',-250,'90000000-0000-4000-8000-000000000007:charge:initial','Historical test charge','90000000-0000-4000-8000-000000000002');
      UPDATE counters SET value=3;
      INSERT INTO pricing_slabs(lab_id,from_report,to_report,rate_paise) VALUES('90000000-0000-4000-8000-000000000001',1,NULL,17);
    `);
    const plansMigration = await readFile(
      join(directory, "0010_named_plans_trials.sql"),
      "utf8",
    );
    await pg.exec(plansMigration);
    expect(
      (
        await pg.query(
          "SELECT name,from_report,to_report,rate_paise FROM pricing_slabs WHERE lab_id IS NULL ORDER BY from_report",
        )
      ).rows,
    ).toEqual([
      { name: "Starter", from_report: 1, to_report: 500, rate_paise: 200 },
      { name: "Growth", from_report: 501, to_report: 2000, rate_paise: 100 },
      { name: "Pro", from_report: 2001, to_report: null, rate_paise: 50 },
    ]);
    expect((await pg.query("SELECT value FROM counters")).rows).toEqual([
      { value: 1 },
    ]);
    expect(
      (
        await pg.query(
          "SELECT name,rate_paise FROM pricing_slabs WHERE lab_id IS NOT NULL",
        )
      ).rows,
    ).toEqual([{ name: "Custom", rate_paise: 17 }]);
    const afterPlans = (
      await pg.query<Record<string, unknown>>("SELECT * FROM wallet_ledger")
    ).rows[0];
    for (const [key, value] of Object.entries(oldLedger))
      expect(afterPlans[key]).toEqual(value);
    expect(
      String(
        (
          await pg.query<{ sum: string }>(
            "SELECT sum(amount_paise) AS sum FROM wallet_ledger",
          )
        ).rows[0].sum,
      ),
    ).toBe("-750");
    const oneRupee = await readFile(join(directory, "0011_starts_at_one.sql"), "utf8");
    await pg.exec("UPDATE pricing_slabs SET rate_paise=333 WHERE lab_id IS NULL");
    await pg.exec(oneRupee);
    await pg.exec(oneRupee);
    expect((await pg.query("SELECT name,rate_paise FROM pricing_slabs WHERE lab_id IS NULL ORDER BY from_report")).rows).toEqual([
      { name: "Starter", rate_paise: 100 }, { name: "Growth", rate_paise: 75 }, { name: "Pro", rate_paise: 50 },
    ]);
    expect((await pg.query("SELECT rate_paise FROM pricing_slabs WHERE lab_id IS NOT NULL")).rows).toEqual([{rate_paise:17}]);
    const afterRates = (await pg.query<Record<string, unknown>>("SELECT * FROM wallet_ledger")).rows[0];
    for (const [key, value] of Object.entries(oldLedger)) expect(afterRates[key]).toEqual(value);
    await pg.exec("UPDATE pricing_slabs SET rate_paise=222 WHERE lab_id IS NULL AND from_report=1");
    await pg.exec(oneRupee);
    expect((await pg.query("SELECT rate_paise FROM pricing_slabs WHERE lab_id IS NULL AND from_report=1")).rows).toEqual([{rate_paise:100}]);
    await pg.exec("UPDATE pricing_slabs SET rate_paise=222 WHERE lab_id IS NULL AND from_report=1");
    await pg.exec(plansMigration);
    expect(
      (
        await pg.query(
          "SELECT rate_paise FROM pricing_slabs WHERE lab_id IS NULL AND from_report=1",
        )
      ).rows,
    ).toEqual([{ rate_paise: 222 }]);
  } finally {
    await pg.close();
  }
});
