-- Customer payment notices are stored as INCOME rows with source CUSTOMER and needs_review = 1
-- until an admin or accountant confirms them. Run once on databases created before this change.
-- Fresh databases get this value from schema.sql directly.

ALTER TABLE finance_transactions
  MODIFY COLUMN source ENUM('ADMIN','WORKER','CUSTOMER') NOT NULL DEFAULT 'ADMIN';
