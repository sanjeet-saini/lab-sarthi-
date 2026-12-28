SELECT set_config('app.platform','on',true);
CREATE SEQUENCE IF NOT EXISTS lab_customer_number START 10001;
CREATE SEQUENCE IF NOT EXISTS reseller_number START 1001;
ALTER TABLE labs ADD COLUMN IF NOT EXISTS customer_code text;
ALTER TABLE resellers ADD COLUMN IF NOT EXISTS reseller_code text;
DO $$ DECLARE r record;
BEGIN
 FOR r IN SELECT id FROM labs WHERE customer_code IS NULL ORDER BY (lower(trim(name))='doctor path lab') DESC,created_at,id LOOP
   UPDATE labs SET customer_code='LS-C'||nextval('lab_customer_number') WHERE id=r.id;
 END LOOP;
 FOR r IN SELECT id FROM resellers WHERE reseller_code IS NULL ORDER BY created_at,id LOOP
   UPDATE resellers SET reseller_code='LS-R'||nextval('reseller_number') WHERE id=r.id;
 END LOOP;
END $$;
ALTER TABLE labs ALTER COLUMN customer_code SET NOT NULL, ALTER COLUMN customer_code SET DEFAULT ('LS-C'||nextval('lab_customer_number'));
ALTER TABLE resellers ALTER COLUMN reseller_code SET NOT NULL, ALTER COLUMN reseller_code SET DEFAULT ('LS-R'||nextval('reseller_number'));
CREATE UNIQUE INDEX IF NOT EXISTS unique_customer_code ON labs(customer_code);
CREATE UNIQUE INDEX IF NOT EXISTS unique_reseller_code ON resellers(reseller_code);
GRANT USAGE ON SEQUENCE lab_customer_number,reseller_number TO app_user;
CREATE OR REPLACE FUNCTION protect_business_code() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN IF to_jsonb(NEW)->>TG_ARGV[0] IS DISTINCT FROM to_jsonb(OLD)->>TG_ARGV[0] THEN RAISE EXCEPTION 'Account ID is permanent'; END IF; RETURN NEW; END $$;
CREATE OR REPLACE TRIGGER permanent_customer_id BEFORE UPDATE OF customer_code ON labs FOR EACH ROW EXECUTE FUNCTION protect_business_code('customer_code');
CREATE OR REPLACE TRIGGER permanent_reseller_id BEFORE UPDATE OF reseller_code ON resellers FOR EACH ROW EXECUTE FUNCTION protect_business_code('reseller_code');
ALTER TABLE wallet_ledger ADD COLUMN IF NOT EXISTS payment_mode text, ADD COLUMN IF NOT EXISTS payment_reference text;
ALTER TABLE platform_settings ADD COLUMN IF NOT EXISTS admin_credit boolean NOT NULL DEFAULT true, ADD COLUMN IF NOT EXISTS admin_impersonate boolean NOT NULL DEFAULT false, ADD COLUMN IF NOT EXISTS reseller_negative boolean NOT NULL DEFAULT false;
ALTER TABLE audit_log ALTER COLUMN lab_id DROP NOT NULL;
