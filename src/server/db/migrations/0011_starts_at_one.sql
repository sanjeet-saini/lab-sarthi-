-- Publish the owner-approved defaults. Replaying is safe and republishes these
-- same rates; lab-specific overrides and historical charges are untouched.
UPDATE pricing_slabs SET rate_paise=100
WHERE lab_id IS NULL AND name='Starter' AND from_report=1 AND to_report=500;
UPDATE pricing_slabs SET rate_paise=75
WHERE lab_id IS NULL AND name='Growth' AND from_report=501 AND to_report=2000;
UPDATE pricing_slabs SET rate_paise=50
WHERE lab_id IS NULL AND name='Pro' AND from_report=2001 AND to_report IS NULL;
