CREATE TABLE IF NOT EXISTS mobile_devices (
 session_id text PRIMARY KEY REFERENCES sessions(id) ON DELETE CASCADE,
 lab_id uuid NOT NULL REFERENCES labs(id), user_id uuid NOT NULL REFERENCES users(id),
 token_hash text UNIQUE NOT NULL, encrypted_token text NOT NULL);
CREATE TABLE IF NOT EXISTS mobile_alerts (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), session_id text NOT NULL REFERENCES mobile_devices(session_id) ON DELETE CASCADE,
 lab_id uuid NOT NULL REFERENCES labs(id), kind text NOT NULL CHECK(kind IN ('report','wallet','trial')),
 created_at timestamptz NOT NULL DEFAULT now(), next_attempt timestamptz NOT NULL DEFAULT now(), attempts integer NOT NULL DEFAULT 0);
DO $$ DECLARE t text; BEGIN FOREACH t IN ARRAY ARRAY['mobile_devices','mobile_alerts'] LOOP
 EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
 EXECUTE format('DROP POLICY IF EXISTS mobile_scope ON %I',t);
 EXECUTE format('CREATE POLICY mobile_scope ON %I USING(current_setting(''app.platform'',true)=''on'' OR lab_id=nullif(current_setting(''app.lab_id'',true),'''')::uuid)',t);
 EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON %I TO app_user',t);
END LOOP; END $$;
CREATE OR REPLACE FUNCTION queue_mobile_alert() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE event_kind text; threshold bigint;
BEGIN
 IF NOT EXISTS(SELECT FROM mobile_devices WHERE lab_id=NEW.lab_id) THEN RETURN NEW; END IF;
 IF TG_TABLE_NAME='reports' THEN event_kind:='report';
 ELSIF TG_TABLE_NAME='wallets' THEN
 SELECT low_balance_paise INTO threshold FROM labs WHERE id=NEW.lab_id;
 IF NOT (OLD.balance_paise>=threshold AND NEW.balance_paise<threshold) THEN RETURN NEW; END IF;
 event_kind:='wallet';
 ELSE event_kind:='trial'; END IF;
 INSERT INTO mobile_alerts(session_id,lab_id,kind)
 SELECT d.session_id,d.lab_id,event_kind FROM mobile_devices d JOIN users u ON u.id=d.user_id
 WHERE d.lab_id=NEW.lab_id AND u.active AND u.lab_role='owner';
 RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS push_report ON reports;
CREATE TRIGGER push_report AFTER INSERT ON reports FOR EACH ROW EXECUTE FUNCTION queue_mobile_alert();
DROP TRIGGER IF EXISTS push_wallet ON wallets;
CREATE TRIGGER push_wallet AFTER UPDATE OF balance_paise ON wallets FOR EACH ROW WHEN(NEW.lab_id IS NOT NULL) EXECUTE FUNCTION queue_mobile_alert();
DROP TRIGGER IF EXISTS push_trial ON trial_reminders;
CREATE TRIGGER push_trial AFTER INSERT ON trial_reminders FOR EACH ROW WHEN(NEW.kind='day5') EXECUTE FUNCTION queue_mobile_alert();
