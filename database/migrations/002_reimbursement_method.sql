-- Records which account (cash or bank) paid a worker reimbursement.
ALTER TABLE finance_transactions
  ADD COLUMN reimbursement_method ENUM('CASH','BANK_TRANSFER') NULL DEFAULT NULL AFTER reimbursed_at;

-- Reimbursements made before this migration were paid from the cash box (the previous fixed rule).
UPDATE finance_transactions
SET reimbursement_method = 'CASH'
WHERE reimbursed_at IS NOT NULL AND reimbursement_method IS NULL;
