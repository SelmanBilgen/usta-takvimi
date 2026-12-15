-- Accountant accounts can be deactivated instead of deleted, so their history stays intact.
ALTER TABLE accountant_accounts
  ADD COLUMN is_active TINYINT(1) NOT NULL DEFAULT 1 AFTER display_name;
