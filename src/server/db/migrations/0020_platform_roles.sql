CREATE TABLE IF NOT EXISTS platform_roles(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),name text NOT NULL,description text NOT NULL DEFAULT '',permissions jsonb NOT NULL DEFAULT '[]');
CREATE UNIQUE INDEX IF NOT EXISTS platform_role_name ON platform_roles(lower(name));
ALTER TABLE platform_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE platform_roles FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS platform_scope ON platform_roles;
CREATE POLICY platform_scope ON platform_roles USING(current_setting('app.platform',true)='on') WITH CHECK(current_setting('app.platform',true)='on');
GRANT SELECT,INSERT,UPDATE,DELETE ON platform_roles TO app_user;
ALTER TABLE users ADD COLUMN IF NOT EXISTS custom_role_id uuid REFERENCES platform_roles(id), ADD COLUMN IF NOT EXISTS platform_grants jsonb NOT NULL DEFAULT '[]', ADD COLUMN IF NOT EXISTS platform_status text NOT NULL DEFAULT 'active', ADD COLUMN IF NOT EXISTS suspension_until timestamptz;
ALTER TABLE users DROP CONSTRAINT IF EXISTS user_roles_valid;
ALTER TABLE users ADD CONSTRAINT user_roles_valid CHECK ((platform_role IS NULL OR platform_role IN ('super_admin','admin','reseller','custom')) AND ((platform_role IS NOT DISTINCT FROM 'custom')=(custom_role_id IS NOT NULL)) AND (lab_role IS NULL OR lab_role IN ('owner','reception','technician','pathologist')));
CREATE OR REPLACE FUNCTION assign_role_grants() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
  NEW.platform_grants:=COALESCE((SELECT permissions FROM platform_roles WHERE id=NEW.custom_role_id),'[]'::jsonb);
  RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER assign_platform_grants BEFORE INSERT OR UPDATE OF custom_role_id,platform_grants ON users FOR EACH ROW EXECUTE FUNCTION assign_role_grants();
CREATE OR REPLACE FUNCTION refresh_role_grants() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
  UPDATE users SET platform_grants=NEW.permissions WHERE custom_role_id=NEW.id;
  RETURN NEW;
END $$;
CREATE OR REPLACE TRIGGER propagate_platform_grants AFTER UPDATE OF permissions ON platform_roles FOR EACH ROW EXECUTE FUNCTION refresh_role_grants();

SELECT set_config('app.platform','on',true);
UPDATE users SET platform_status='disabled' WHERE platform_role IS NOT NULL AND NOT active AND platform_status='active';
ALTER TABLE enquiries ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'new' CHECK(status IN ('new','contacted','closed'));
