-- Upgrade defaults once; reruns preserve subsequent owner edits and overrides.
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='pricing_slabs' AND column_name='name') THEN
  ALTER TABLE pricing_slabs ADD COLUMN name text NOT NULL DEFAULT 'Custom';
  DELETE FROM pricing_slabs WHERE lab_id IS NULL;
  INSERT INTO pricing_slabs(name,from_report,to_report,rate_paise) VALUES
   ('Starter',1,500,200),('Growth',501,2000,100),('Pro',2001,NULL,50);
 END IF;
END $$;
ALTER TABLE labs ADD COLUMN IF NOT EXISTS city text NOT NULL DEFAULT '';
ALTER TABLE labs ADD COLUMN IF NOT EXISTS trial_started_at timestamptz;
ALTER TABLE labs ADD COLUMN IF NOT EXISTS trial_ends_at timestamptz;
ALTER TABLE labs ADD COLUMN IF NOT EXISTS paid_top_up_at timestamptz;
ALTER TABLE wallets ADD COLUMN IF NOT EXISTS trial_credit_remaining_paise bigint NOT NULL DEFAULT 0 CHECK(trial_credit_remaining_paise>=0);
ALTER TABLE wallet_ledger ADD COLUMN IF NOT EXISTS trial_amount_paise bigint NOT NULL DEFAULT 0 CHECK(trial_amount_paise>=0);
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='invoices' AND column_name='report_billing_processed') THEN
  ALTER TABLE invoices ADD COLUMN report_billing_processed boolean NOT NULL DEFAULT false;
  UPDATE invoices SET report_billing_processed=true WHERE pricing_month IS NOT NULL OR billing_model='legacy_test';
  UPDATE counters c SET value=(SELECT count(*)::integer FROM invoices i WHERE i.lab_id=c.lab_id AND
   (i.total_paise>0 OR (i.billing_model='report' AND (i.report_charge_paise>0 OR EXISTS (
     SELECT 1 FROM wallets v JOIN wallet_ledger w ON w.wallet_id=v.id
     WHERE v.lab_id=i.lab_id AND w.ref=i.id::text||':charge:initial' AND w.type='debit'
     AND (w.amount_paise<0 OR w.reason='One patient case report')
   )))) AND
   'report-month:'||coalesce(i.pricing_month,to_char(i.created_at AT TIME ZONE 'Asia/Kolkata','YYYY-MM'))=c.key)
  WHERE c.key LIKE 'report-month:%';
 END IF;
END $$;
-- Historical report ordinals remain immutable even when removing free cases
-- from volume makes their old ordinals larger than the corrected count.
-- Wallet locking and invoice processing markers enforce new-charge idempotency.
DROP INDEX IF EXISTS invoice_monthly_report;
CREATE INDEX IF NOT EXISTS invoice_monthly_reports ON invoices(lab_id,pricing_month);
ALTER TABLE enquiries ADD COLUMN IF NOT EXISTS branches integer;
ALTER TABLE enquiries ADD COLUMN IF NOT EXISTS expected_reports integer;
ALTER TABLE enquiries ADD COLUMN IF NOT EXISTS current_software text;
CREATE TABLE IF NOT EXISTS trial_claims (
 lab_id uuid PRIMARY KEY REFERENCES labs(id), email text NOT NULL UNIQUE, phone text NOT NULL UNIQUE, lab_key text NOT NULL UNIQUE
);
CREATE TABLE IF NOT EXISTS signup_requests (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), name text NOT NULL, lab_name text NOT NULL, city text NOT NULL,
 email text NOT NULL, phone text NOT NULL, lab_key text NOT NULL, digest text NOT NULL,
 expires_at timestamptz NOT NULL, attempts integer NOT NULL DEFAULT 0, consumed boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS trial_reminders (
 lab_id uuid NOT NULL REFERENCES labs(id), kind text NOT NULL, sent_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(lab_id,kind)
);
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['trial_claims','signup_requests','trial_reminders'] LOOP
  EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('DROP POLICY IF EXISTS platform_only ON %I',t);
  EXECUTE format('CREATE POLICY platform_only ON %I FOR ALL USING (current_setting(''app.platform'',true)=''on'') WITH CHECK (current_setting(''app.platform'',true)=''on'')',t);
  EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON %I TO app_user',t);
 END LOOP;
END $$;
