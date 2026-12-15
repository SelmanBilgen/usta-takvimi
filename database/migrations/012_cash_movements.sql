CREATE TABLE IF NOT EXISTS cash_movements (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  movement_type ENUM('OPENING_BALANCE','OTHER_INCOME','OTHER_EXPENSE','TRANSFER') NOT NULL,
  account ENUM('CASH','HAND_CASH','BANK') NOT NULL,
  destination_account ENUM('CASH','HAND_CASH','BANK') NULL,
  gross_amount DECIMAL(12,2) NOT NULL,
  net_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
  vat_rate TINYINT UNSIGNED NOT NULL DEFAULT 0,
  vat_amount DECIMAL(12,2) NOT NULL DEFAULT 0,
  vat_recoverable TINYINT(1) NOT NULL DEFAULT 0,
  document_status ENUM('PENDING','DOCUMENTED','MISSING','UNKNOWN') NOT NULL DEFAULT 'UNKNOWN',
  document_type ENUM('INVOICE','RECEIPT','BANK_RECEIPT','OTHER','NONE') NOT NULL DEFAULT 'NONE',
  description VARCHAR(500) NOT NULL,
  receipt_url VARCHAR(1000) NULL,
  movement_date DATE NOT NULL,
  archived_at TIMESTAMP NULL DEFAULT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT chk_cash_movement_amount CHECK (gross_amount > 0),
  CONSTRAINT chk_cash_movement_vat_rate CHECK (vat_rate IN (0,1,10,20)),
  CONSTRAINT chk_cash_movement_accounts CHECK (
    (movement_type = 'TRANSFER' AND destination_account IS NOT NULL AND destination_account <> account AND vat_amount = 0 AND vat_recoverable = 0)
    OR (movement_type <> 'TRANSFER' AND destination_account IS NULL)
  ),
  KEY idx_cash_movement_date (movement_date),
  KEY idx_cash_movement_account_date (account, movement_date)
) ENGINE=InnoDB;