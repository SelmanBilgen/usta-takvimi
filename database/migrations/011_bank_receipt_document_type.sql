-- Distinguish bank payment evidence from generic supporting documents.
ALTER TABLE finance_transactions
  MODIFY COLUMN document_type ENUM('INVOICE','RECEIPT','BANK_RECEIPT','OTHER','NONE') NOT NULL DEFAULT 'NONE';