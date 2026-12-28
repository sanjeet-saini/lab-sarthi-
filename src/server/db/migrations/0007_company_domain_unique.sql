CREATE UNIQUE INDEX lab_oidc_domain_unique ON lab_settings(lower(oidc_domain))
WHERE oidc_domain IS NOT NULL;
