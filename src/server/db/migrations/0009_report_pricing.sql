CREATE TABLE IF NOT EXISTS pricing_slabs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lab_id uuid REFERENCES labs(id),
  from_report integer NOT NULL CHECK (from_report >= 1),
  to_report integer CHECK (to_report >= from_report),
  rate_paise integer NOT NULL CHECK (rate_paise >= 0)
);
CREATE UNIQUE INDEX IF NOT EXISTS pricing_default_slab_start ON pricing_slabs(from_report) WHERE lab_id IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS pricing_lab_slab_start ON pricing_slabs(lab_id,from_report) WHERE lab_id IS NOT NULL;
INSERT INTO pricing_slabs (from_report,to_report,rate_paise)
SELECT v.* FROM (VALUES (1,300,200),(301,1000,150),(1001,3000,100),(3001,6000,75),(6001,NULL,50)) v
WHERE NOT EXISTS (SELECT 1 FROM pricing_slabs WHERE lab_id IS NULL);
ALTER TABLE pricing_slabs ENABLE ROW LEVEL SECURITY;
ALTER TABLE pricing_slabs FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS pricing_read ON pricing_slabs;
CREATE POLICY pricing_read ON pricing_slabs FOR SELECT USING (lab_id IS NULL OR current_setting('app.platform',true)='on' OR lab_id=nullif(current_setting('app.lab_id',true),'')::uuid);
DROP POLICY IF EXISTS pricing_write ON pricing_slabs;
CREATE POLICY pricing_write ON pricing_slabs FOR ALL USING (current_setting('app.platform',true)='on') WITH CHECK (current_setting('app.platform',true)='on');
GRANT SELECT, INSERT, UPDATE, DELETE ON pricing_slabs TO app_user;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='invoices' AND column_name='billing_model') THEN
    UPDATE platform_settings SET trial_credit_paise=10000 WHERE trial_credit_paise=0;
  END IF;
END $$;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS billing_model text NOT NULL DEFAULT 'legacy_test';
ALTER TABLE invoices ALTER COLUMN billing_model SET DEFAULT 'report';
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS report_charge_paise bigint NOT NULL DEFAULT 0 CHECK (report_charge_paise >= 0);
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS pricing_month text;
ALTER TABLE invoices ADD COLUMN IF NOT EXISTS report_number integer;
ALTER TABLE wallet_ledger ADD COLUMN IF NOT EXISTS report_rate_paise bigint CHECK (report_rate_paise >= 0);
ALTER TABLE wallet_ledger ADD COLUMN IF NOT EXISTS report_number integer;
ALTER TABLE wallet_ledger ADD COLUMN IF NOT EXISTS pricing_month text;
CREATE UNIQUE INDEX IF NOT EXISTS invoice_monthly_report ON invoices(lab_id,pricing_month,report_number) WHERE pricing_month IS NOT NULL;
-- Existing cases contribute to their calendar month's volume without changing their charges.
INSERT INTO counters(lab_id,key,value)
SELECT lab_id, 'report-month:' || to_char(created_at AT TIME ZONE 'Asia/Kolkata','YYYY-MM'), count(*)::integer
FROM invoices WHERE billing_model='legacy_test'
GROUP BY lab_id, to_char(created_at AT TIME ZONE 'Asia/Kolkata','YYYY-MM')
ON CONFLICT (lab_id,key) DO NOTHING;
ALTER TABLE platform_settings ALTER COLUMN trial_credit_paise SET DEFAULT 10000;

ALTER TABLE enquiries ADD COLUMN IF NOT EXISTS lab_name text NOT NULL DEFAULT '';
ALTER TABLE enquiries ADD COLUMN IF NOT EXISTS city text NOT NULL DEFAULT '';
ALTER TABLE enquiries ADD COLUMN IF NOT EXISTS preferred_time text;
ALTER TABLE enquiries ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'contact';
