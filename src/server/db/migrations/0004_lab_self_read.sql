-- Read-only access to the active lab identity and billing configuration.
-- The platform policy still exclusively controls INSERT/UPDATE/DELETE.
CREATE POLICY lab_self_read ON labs FOR SELECT
USING (id = nullif(current_setting('app.lab_id',true),'')::uuid);
