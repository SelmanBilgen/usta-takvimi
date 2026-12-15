-- Admin can grant an accountant the admin's write powers (requests, workers, expertises, assignments).
ALTER TABLE accountant_accounts
  ADD COLUMN has_admin_access TINYINT(1) NOT NULL DEFAULT 0 AFTER is_active;
