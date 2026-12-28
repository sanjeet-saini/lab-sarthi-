SELECT set_config('app.platform','on',true);
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS parent_id text REFERENCES sessions(id) ON DELETE CASCADE;
ALTER TABLE labs ADD COLUMN IF NOT EXISTS pricing_plan text NOT NULL DEFAULT 'standard' CHECK(pricing_plan IN ('standard','custom','reseller'));
UPDATE labs SET pricing_plan='custom' WHERE pricing_plan='standard' AND EXISTS(SELECT 1 FROM pricing_slabs s WHERE s.lab_id=labs.id);
CREATE OR REPLACE FUNCTION tag_impersonated_write() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE actor text := nullif(current_setting('app.impersonated_by',true),'');
BEGIN
 IF actor IS NOT NULL THEN NEW.details := NEW.details || jsonb_build_object('impersonatedBy',actor); END IF;
 RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER tag_impersonation BEFORE INSERT ON audit_log FOR EACH ROW EXECUTE FUNCTION tag_impersonated_write();
ALTER TABLE invitations ADD COLUMN IF NOT EXISTS purpose text NOT NULL DEFAULT 'invite' CHECK(purpose IN ('invite','reset'));

-- Cascading session revocation (password changes and sign-out) must also close the audit trail.
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS impersonator_id uuid REFERENCES users(id);
CREATE OR REPLACE FUNCTION audit_impersonation_end() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO audit_log(lab_id,user_id,action,entity_id,details)
  SELECT u.lab_id, OLD.impersonator_id, 'impersonation.end', u.id::text,
    jsonb_build_object('reason', CASE WHEN OLD.expires_at <= now() THEN 'expired'
      ELSE coalesce(nullif(current_setting('app.impersonation_end',true),''),'revoked') END)
  FROM users u WHERE u.id=OLD.user_id;
  RETURN OLD;
END $$;
CREATE OR REPLACE TRIGGER close_impersonation AFTER DELETE ON sessions
FOR EACH ROW WHEN (OLD.impersonator_id IS NOT NULL) EXECUTE FUNCTION audit_impersonation_end();
