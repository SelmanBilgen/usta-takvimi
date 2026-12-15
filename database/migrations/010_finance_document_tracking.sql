-- Track invoice/receipt state separately from payment method and VAT rate.
-- Existing income documents are left unknown because payment evidence is not necessarily a sales invoice.

ALTER TABLE finance_transactions
  ADD COLUMN document_status ENUM('PENDING','DOCUMENTED','MISSING','UNKNOWN') NOT NULL DEFAULT 'UNKNOWN' AFTER receipt_url,
  ADD COLUMN document_type ENUM('INVOICE','RECEIPT','BANK_RECEIPT','OTHER','NONE') NOT NULL DEFAULT 'NONE' AFTER document_status,
  ADD COLUMN vat_recoverable TINYINT(1) NOT NULL DEFAULT 0 AFTER document_type;

UPDATE finance_transactions
SET document_status = 'DOCUMENTED', document_type = 'RECEIPT'
WHERE direction = 'EXPENSE' AND receipt_url IS NOT NULL;