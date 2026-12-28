ALTER TABLE notifications ADD COLUMN IF NOT EXISTS wa_notify_after timestamptz;
CREATE TABLE IF NOT EXISTS whatsapp_accounts (
 lab_id uuid PRIMARY KEY REFERENCES labs(id), status text NOT NULL DEFAULT 'disconnected',
 wanted boolean NOT NULL DEFAULT false, notice boolean NOT NULL DEFAULT false, qr text,
 linked_number text, linked_name text, meta text, meta_hint text, templates jsonb NOT NULL DEFAULT '[]',
 settings jsonb NOT NULL DEFAULT '{}', next_send timestamptz, updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS wa_report_tenant ON reports(lab_id,id);
CREATE TABLE IF NOT EXISTS whatsapp_jobs (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), lab_id uuid NOT NULL REFERENCES labs(id),
 report_id uuid REFERENCES reports(id), recipient text NOT NULL, phone text, body text NOT NULL,
 status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','sending','sent','delivered','read','failed')),
 attempts integer NOT NULL DEFAULT 0, provider text, message_id text, error text, started_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(lab_id,report_id) REFERENCES reports(lab_id,id),
 UNIQUE(lab_id,report_id,recipient)
);
CREATE INDEX IF NOT EXISTS whatsapp_pending ON whatsapp_jobs(status,created_at);
CREATE INDEX IF NOT EXISTS whatsapp_jobs_message_id_idx ON whatsapp_jobs(lab_id,message_id);
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['whatsapp_accounts','whatsapp_jobs'] LOOP
 EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY',t);
 EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY',t);
 EXECUTE format('DROP POLICY IF EXISTS wa_scope ON %I',t);
 EXECUTE format('CREATE POLICY wa_scope ON %I USING (current_setting(''app.platform'',true)=''on'' OR lab_id=nullif(current_setting(''app.lab_id'',true),'''')::uuid)',t);
 EXECUTE format('GRANT SELECT,INSERT,UPDATE ON %I TO app_user',t);
 END LOOP; END $$;
CREATE TABLE IF NOT EXISTS whatsapp_receipts (
 lab_id uuid NOT NULL REFERENCES labs(id), provider text NOT NULL, message_id text NOT NULL,
 status text NOT NULL, error text, created_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY(lab_id,provider,message_id)
);
ALTER TABLE whatsapp_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE whatsapp_receipts FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS wa_scope ON whatsapp_receipts;
CREATE POLICY wa_scope ON whatsapp_receipts USING(current_setting('app.platform',true)='on' OR lab_id=nullif(current_setting('app.lab_id',true),'')::uuid);
GRANT SELECT,INSERT,UPDATE,DELETE ON whatsapp_receipts TO app_user;

-- Receipts can reach the webhook before the sender has saved the provider message ID.
CREATE OR REPLACE FUNCTION wa_observe_receipt(lab uuid, channel text, mid text, delivery text, reason text)
RETURNS void LANGUAGE plpgsql SECURITY INVOKER AS $$
BEGIN
 IF delivery NOT IN ('read','delivered','failed') OR channel NOT IN ('meta','qr') OR length(mid)>256 THEN RETURN; END IF;
 PERFORM pg_advisory_xact_lock(hashtextextended(lab::text||channel||mid,0));
 UPDATE whatsapp_jobs SET status=delivery,error=reason,updated_at=now()
 WHERE lab_id=lab AND provider=channel AND message_id=mid AND
 (status='sent' OR (status='delivered' AND delivery='read'));
 IF NOT FOUND AND EXISTS(SELECT 1 FROM whatsapp_jobs WHERE lab_id=lab AND provider=channel AND status='sending') THEN
 INSERT INTO whatsapp_receipts(lab_id,provider,message_id,status,error) VALUES(lab,channel,mid,delivery,reason)
 ON CONFLICT(lab_id,provider,message_id) DO UPDATE SET status=excluded.status,error=excluded.error
 WHERE whatsapp_receipts.status='delivered' AND excluded.status='read';
 END IF;
END $$;
ALTER TABLE platform_settings ADD COLUMN IF NOT EXISTS msg91_whatsapp text;
ALTER TABLE platform_settings ADD COLUMN IF NOT EXISTS wa_fee_paise integer NOT NULL DEFAULT 0 CHECK(wa_fee_paise>=0);
ALTER TABLE whatsapp_accounts ADD COLUMN IF NOT EXISTS quota_day date, ADD COLUMN IF NOT EXISTS quota_used integer NOT NULL DEFAULT 0;
ALTER TABLE whatsapp_jobs ADD COLUMN IF NOT EXISTS fallback_provider text, ADD COLUMN IF NOT EXISTS fee integer NOT NULL DEFAULT 0, ADD COLUMN IF NOT EXISTS trial_fee integer NOT NULL DEFAULT 0;
