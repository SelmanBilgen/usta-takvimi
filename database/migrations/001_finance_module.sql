-- Finance module migration (run once on databases created before this change).
-- MySQL 8+. Fresh databases get these objects from schema.sql directly.

ALTER TABLE requests
  ADD COLUMN estimated_cost DECIMAL(12,2) NOT NULL DEFAULT 0 AFTER estimated_worker_count,
  ADD COLUMN contract_total DECIMAL(12,2) NOT NULL DEFAULT 0 AFTER estimated_cost,
  ADD COLUMN archived_at TIMESTAMP NULL DEFAULT NULL AFTER contract_total;

CREATE TABLE IF NOT EXISTS project_tasks (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  request_id BIGINT UNSIGNED NOT NULL,
  expertise_id BIGINT UNSIGNED NULL,
  title VARCHAR(180) NOT NULL,
  estimated_cost DECIMAL(12,2) NOT NULL DEFAULT 0,
  contract_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
  status ENUM('OPEN','COMPLETED') NOT NULL DEFAULT 'OPEN',
  completed_at TIMESTAMP NULL DEFAULT NULL,
  archived_at TIMESTAMP NULL DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT chk_project_tasks_costs CHECK (estimated_cost >= 0 AND contract_amount >= 0),
  CONSTRAINT fk_project_tasks_request
    FOREIGN KEY (request_id) REFERENCES requests(id)
    ON UPDATE CASCADE ON DELETE CASCADE,
  CONSTRAINT fk_project_tasks_expertise
    FOREIGN KEY (expertise_id) REFERENCES expertises(id)
    ON UPDATE CASCADE ON DELETE SET NULL,
  KEY idx_project_tasks_request (request_id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS finance_transactions (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  direction ENUM('INCOME','EXPENSE') NOT NULL,
  request_id BIGINT UNSIGNED NOT NULL,
  task_id BIGINT UNSIGNED NULL,
  worker_id BIGINT UNSIGNED NULL,
  paid_by ENUM('COMPANY','WORKER') NOT NULL DEFAULT 'COMPANY',
  payment_method ENUM('CASH','BANK_TRANSFER','CARD') NOT NULL DEFAULT 'CASH',
  vat_rate TINYINT UNSIGNED NOT NULL DEFAULT 20,
  gross_amount DECIMAL(12,2) NOT NULL,
  vat_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
  net_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
  description VARCHAR(500) NULL,
  receipt_url VARCHAR(1000) NULL,
  source ENUM('ADMIN','WORKER') NOT NULL DEFAULT 'ADMIN',
  needs_review TINYINT(1) NOT NULL DEFAULT 0,
  transaction_date DATE NOT NULL,
  reimbursed_at TIMESTAMP NULL DEFAULT NULL,
  archived_at TIMESTAMP NULL DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT chk_finance_amount CHECK (gross_amount > 0),
  CONSTRAINT chk_finance_vat_rate CHECK (vat_rate IN (0,1,10,20)),
  CONSTRAINT chk_finance_income_task CHECK (direction = 'EXPENSE' OR task_id IS NULL),
  CONSTRAINT fk_finance_request
    FOREIGN KEY (request_id) REFERENCES requests(id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  CONSTRAINT fk_finance_task
    FOREIGN KEY (task_id) REFERENCES project_tasks(id)
    ON UPDATE RESTRICT ON DELETE RESTRICT,
  CONSTRAINT fk_finance_worker
    FOREIGN KEY (worker_id) REFERENCES workers(id)
    ON UPDATE CASCADE ON DELETE RESTRICT,
  KEY idx_finance_request (request_id),
  KEY idx_finance_date (transaction_date),
  KEY idx_finance_worker_reimb (worker_id, reimbursed_at)
) ENGINE=InnoDB;
