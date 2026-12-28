-- Ordinary ledger/audit rows remain append-only. This narrowly scoped helper
-- permits removal of service smoke fixtures without granting DELETE to app_user.
CREATE OR REPLACE FUNCTION cleanup_dummy_smoke_history(p_lab uuid, p_slug text, p_owner uuid, p_approver uuid)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF current_setting('app.platform',true) IS DISTINCT FROM 'on' OR NOT EXISTS (
    SELECT 1 FROM public.labs WHERE id=p_lab AND slug=p_slug
      AND slug ~ '^zz-dummy-smoke-[0-9]+$'
      AND name='ZZ Dummy Smoke Lab' AND status='trial'
      AND reseller_id IS NULL AND paid_top_up_at IS NULL
  ) THEN RAISE EXCEPTION 'Not an owned dummy smoke lab'; END IF;
  IF p_owner=p_approver OR EXISTS (
    SELECT 1 FROM public.users WHERE lab_id=p_lab AND (
      id NOT IN (p_owner,p_approver) OR password_hash IS NOT NULL OR
      email IS DISTINCT FROM id::text||'@smoke.invalid' OR platform_role IS NOT NULL
    )
  ) OR (SELECT count(*) FROM public.users WHERE lab_id=p_lab) <> 2
    OR EXISTS (SELECT 1 FROM public.trial_claims WHERE lab_id=p_lab)
    OR EXISTS (SELECT 1 FROM public.wallet_ledger WHERE lab_id=p_lab AND type NOT IN ('trial_credit','debit'))
  THEN RAISE EXCEPTION 'Dummy smoke lab contains non-smoke activity'; END IF;
  DELETE FROM public.wallet_ledger WHERE lab_id=p_lab;
  DELETE FROM public.audit_log WHERE lab_id=p_lab;
END $$;
REVOKE ALL ON FUNCTION cleanup_dummy_smoke_history(uuid,text,uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION cleanup_dummy_smoke_history(uuid,text,uuid,uuid) TO app_user;
