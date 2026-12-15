-- Elden Nakit is a transfer source only; balances roll into the cash register.
ALTER TABLE cash_movements
  MODIFY COLUMN destination_account ENUM('CASH','BANK') NULL;
