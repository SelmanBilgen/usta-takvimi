-- Admin-entered daily payment per worker on a project. Task estimated_cost = daily_rate x assigned days.
-- Run once on databases created before this change. Fresh databases get this column from schema.sql directly.

ALTER TABLE project_tasks
  ADD COLUMN daily_rate DECIMAL(12,2) NOT NULL DEFAULT 0 AFTER contract_amount,
  ADD CONSTRAINT chk_project_tasks_daily_rate CHECK (daily_rate >= 0);
