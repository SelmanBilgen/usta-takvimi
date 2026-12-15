-- Task budget = worker wage estimate (estimated_cost, daily_rate x assigned days) + material_budget.
-- Worker wage payments are stored as EXPENSE rows with is_wage = 1.
-- Run once on databases created before this change. Fresh databases get these columns from schema.sql directly.

ALTER TABLE project_tasks
  ADD COLUMN material_budget DECIMAL(12,2) NOT NULL DEFAULT 0 AFTER daily_rate,
  ADD CONSTRAINT chk_project_tasks_material_budget CHECK (material_budget >= 0);

ALTER TABLE finance_transactions
  ADD COLUMN is_wage TINYINT(1) NOT NULL DEFAULT 0 AFTER needs_review;
