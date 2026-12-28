ALTER TABLE lab_settings ADD COLUMN IF NOT EXISTS oidc_status text NOT NULL DEFAULT 'pending';
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'lab_oidc_status_valid') THEN
    ALTER TABLE lab_settings ADD CONSTRAINT lab_oidc_status_valid CHECK (oidc_status IN ('pending', 'approved'));
  END IF;
END $$;

ALTER TABLE reports ADD COLUMN IF NOT EXISTS superseded boolean NOT NULL DEFAULT false;
UPDATE reports SET superseded = true WHERE revoked AND NOT superseded;
ALTER TABLE reports DROP CONSTRAINT IF EXISTS reports_case_id_unique;
CREATE UNIQUE INDEX IF NOT EXISTS reports_current_case_unique ON reports(case_id) WHERE NOT revoked AND NOT superseded;
UPDATE cases SET stage = 'pathologist_review'
WHERE stage IN ('report_ready', 'delivered')
AND EXISTS (SELECT 1 FROM reports WHERE reports.case_id = cases.id AND reports.superseded)
AND NOT EXISTS (SELECT 1 FROM reports WHERE reports.case_id = cases.id AND NOT reports.revoked AND NOT reports.superseded);
