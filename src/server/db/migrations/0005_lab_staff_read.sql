-- Server permission checks read a fresh role in the existing tenant transaction.
-- API responses must select only the safe staff fields, never password hashes.
CREATE POLICY lab_staff_read ON users FOR SELECT
USING (lab_id = nullif(current_setting('app.lab_id',true),'')::uuid);
