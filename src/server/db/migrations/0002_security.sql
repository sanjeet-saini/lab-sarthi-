DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_user') THEN
    CREATE ROLE app_user LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
END $$;
GRANT USAGE ON SCHEMA public TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO app_user;
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['lab_settings','signatories','role_permissions','audit_log','doctors','patients','test_categories','tests','test_parameters','parameter_ranges','invoices','invoice_items','payments','samples','results','cases','reports','counters','notifications','delete_requests'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename=t AND policyname='tenant_scope') THEN
      EXECUTE format('CREATE POLICY tenant_scope ON %I USING (current_setting(''app.platform'',true) = ''on'' OR lab_id = nullif(current_setting(''app.lab_id'',true),'''')::uuid) WITH CHECK (current_setting(''app.platform'',true) = ''on'' OR lab_id = nullif(current_setting(''app.lab_id'',true),'''')::uuid)',t);
    END IF;
  END LOOP;
  FOREACH t IN ARRAY ARRAY['resellers','labs','users','sessions','login_codes','invitations','platform_settings','enquiries','rate_limits'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename=t AND policyname='platform_scope') THEN
      EXECUTE format('CREATE POLICY platform_scope ON %I USING (current_setting(''app.platform'',true) = ''on'') WITH CHECK (current_setting(''app.platform'',true) = ''on'')',t);
    END IF;
  END LOOP;
  FOREACH t IN ARRAY ARRAY['wallets','wallet_ledger'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
    IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE tablename=t AND policyname='wallet_scope') THEN
      EXECUTE format('CREATE POLICY wallet_scope ON %I USING (current_setting(''app.platform'',true) = ''on'' OR lab_id = nullif(current_setting(''app.lab_id'',true),'''')::uuid) WITH CHECK (current_setting(''app.platform'',true) = ''on'' OR lab_id = nullif(current_setting(''app.lab_id'',true),'''')::uuid)',t);
    END IF;
  END LOOP;
END $$;
ALTER TABLE wallets ADD CONSTRAINT wallet_nonnegative CHECK (balance_paise >= 0);
ALTER TABLE wallets ADD CONSTRAINT wallet_owner_scope CHECK ((owner_type='lab' AND lab_id=owner_id) OR (owner_type='reseller' AND lab_id IS NULL));
ALTER TABLE labs ADD CONSTRAINT lab_rates_nonnegative CHECK (per_test_rate_paise >= 0 AND low_balance_paise >= 0 AND invoice_start >= 1);
ALTER TABLE invoices ADD CONSTRAINT invoice_money_valid CHECK (subtotal_paise>=0 AND discount_paise>=0 AND total_paise>=0 AND paid_paise>=0 AND due_paise>=0 AND paid_paise+due_paise=total_paise);
ALTER TABLE tests ADD CONSTRAINT price_nonnegative CHECK (price_paise>=0);
ALTER TABLE patients ADD CONSTRAINT patient_valid CHECK (age_days>=0 AND gender IN ('M','F','O'));
ALTER TABLE users ADD CONSTRAINT user_roles_valid CHECK ((platform_role IS NULL OR platform_role IN ('super_admin','admin','reseller')) AND (lab_role IS NULL OR lab_role IN ('owner','reception','technician','pathologist')));
ALTER TABLE cases ADD CONSTRAINT stage_valid CHECK (stage IN ('payment_pending','sample_collection','results_entry','pathologist_review','report_ready','delivered','cancelled'));
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['users','patients','doctors','lab_settings','resellers'] LOOP
    EXECUTE format('ALTER TABLE %I ADD CONSTRAINT phone_valid CHECK (phone IS NULL OR phone ~ ''^\+91 [6-9][0-9]{9}$'')',t);
  END LOOP;
END $$;
ALTER TABLE lab_settings ADD CONSTRAINT phone2_valid CHECK (phone2 IS NULL OR phone2 ~ '^\+91 [6-9][0-9]{9}$');
ALTER TABLE invoices ADD CONSTRAINT invoice_patient_tenant FOREIGN KEY(lab_id,patient_id) REFERENCES patients(lab_id,id);
ALTER TABLE invoices ADD CONSTRAINT invoice_doctor_tenant FOREIGN KEY(lab_id,doctor_id) REFERENCES doctors(lab_id,id);
ALTER TABLE cases ADD CONSTRAINT case_patient_tenant FOREIGN KEY(lab_id,patient_id) REFERENCES patients(lab_id,id);
ALTER TABLE cases ADD CONSTRAINT case_invoice_tenant FOREIGN KEY(lab_id,invoice_id) REFERENCES invoices(lab_id,id);
ALTER TABLE invoice_items ADD CONSTRAINT item_test_tenant FOREIGN KEY(lab_id,test_id) REFERENCES tests(lab_id,id);
ALTER TABLE invoice_items ADD CONSTRAINT item_invoice_tenant FOREIGN KEY(lab_id,invoice_id) REFERENCES invoices(lab_id,id);
ALTER TABLE tests ADD CONSTRAINT category_tenant FOREIGN KEY(lab_id,category_id) REFERENCES test_categories(lab_id,id);
ALTER TABLE test_parameters ADD CONSTRAINT parameter_test_tenant FOREIGN KEY(lab_id,test_id) REFERENCES tests(lab_id,id);
ALTER TABLE parameter_ranges ADD CONSTRAINT range_parameter_tenant FOREIGN KEY(lab_id,parameter_id) REFERENCES test_parameters(lab_id,id);
ALTER TABLE samples ADD CONSTRAINT sample_case_tenant FOREIGN KEY(lab_id,case_id) REFERENCES cases(lab_id,id);
ALTER TABLE payments ADD CONSTRAINT payment_invoice_tenant FOREIGN KEY(lab_id,invoice_id) REFERENCES invoices(lab_id,id);
ALTER TABLE reports ADD CONSTRAINT report_case_tenant FOREIGN KEY(lab_id,case_id) REFERENCES cases(lab_id,id);
ALTER TABLE results ADD CONSTRAINT result_case_tenant FOREIGN KEY(lab_id,case_id) REFERENCES cases(lab_id,id);
ALTER TABLE results ADD CONSTRAINT result_item_tenant FOREIGN KEY(lab_id,item_id) REFERENCES invoice_items(lab_id,id);
ALTER TABLE results ADD CONSTRAINT result_parameter_tenant FOREIGN KEY(lab_id,parameter_id) REFERENCES test_parameters(lab_id,id);
-- Ledger and audit are append-only even for the application role.
REVOKE UPDATE, DELETE ON wallet_ledger, audit_log FROM app_user;
INSERT INTO platform_settings(id) VALUES(1) ON CONFLICT DO NOTHING;
