ALTER TABLE wallets ADD CONSTRAINT wallet_explicit_scope CHECK (
  (owner_type='lab' AND lab_id IS NOT NULL AND lab_id=owner_id)
  OR (owner_type='reseller' AND lab_id IS NULL)
);
ALTER TABLE wallets ADD CONSTRAINT wallet_lab_id UNIQUE(lab_id,id);
ALTER TABLE wallet_ledger ADD CONSTRAINT ledger_wallet_tenant FOREIGN KEY(lab_id,wallet_id) REFERENCES wallets(lab_id,id);
