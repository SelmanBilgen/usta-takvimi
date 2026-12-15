import { ResultSetHeader, RowDataPacket } from "mysql2";

import { dbPool } from "../../shared/db/pool.js";
import { FallbackCashMovement, fallbackState, isDatabaseAvailable } from "../../shared/fallback-store.js";
import { NotFoundError, ValidationError } from "../../shared/errors/app-error.js";
import { CashAccount, CashDestinationAccount, CashMovementRecord, CashMovementType, FinanceDocumentStatus, FinanceDocumentType, FinanceRecord, VatRate, calculateBalances, splitVat } from "./finance.calculations.js";
import { listFinanceRecords } from "./finance.repository.js";

export interface CashMovementView extends CashMovementRecord {
  id: number;
  description: string;
  receiptUrl: string | null;
}

export interface CashMovementInput {
  movementType: CashMovementType;
  account: CashAccount;
  destinationAccount?: CashDestinationAccount | null;
  amount: number;
  amountIncludesVat: boolean;
  vatRate: VatRate;
  vatRecoverable?: boolean;
  documentStatus?: FinanceDocumentStatus;
  documentType?: FinanceDocumentType;
  description: string;
  receiptUrl?: string | null;
  movementDate: string;
}

interface CashMovementRow extends RowDataPacket {
  id: number;
  movement_type: CashMovementType;
  account: CashAccount;
  destination_account: CashDestinationAccount | null;
  gross_amount: string;
  net_amount: string;
  vat_rate: number;
  vat_amount: string;
  vat_recoverable: number;
  document_status: FinanceDocumentStatus;
  document_type: FinanceDocumentType;
  description: string;
  receipt_url: string | null;
  movement_date: Date | string;
  archived_at: Date | null;
}

function dateOnly(value: Date | string): string {
  if (typeof value === "string") return value.slice(0, 10);
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
}

function mapRow(row: CashMovementRow): CashMovementView {
  return {
    id: Number(row.id),
    movementType: row.movement_type,
    account: row.account,
    destinationAccount: row.destination_account,
    grossAmount: Number(row.gross_amount),
    netAmount: Number(row.net_amount),
    vatRate: row.vat_rate as VatRate,
    vatAmount: Number(row.vat_amount),
    vatRecoverable: Boolean(row.vat_recoverable),
    documentStatus: row.document_status,
    documentType: row.document_type,
    description: row.description,
    receiptUrl: row.receipt_url,
    movementDate: dateOnly(row.movement_date),
    archivedAt: row.archived_at ? (row.archived_at instanceof Date ? row.archived_at.toISOString() : String(row.archived_at)) : null
  };
}

function mapFallback(row: FallbackCashMovement): CashMovementView {
  return {
    id: row.id,
    movementType: row.movement_type,
    account: row.account,
    destinationAccount: row.destination_account,
    grossAmount: row.gross_amount,
    netAmount: row.net_amount,
    vatRate: row.vat_rate,
    vatAmount: row.vat_amount,
    vatRecoverable: row.vat_recoverable,
    documentStatus: row.document_status,
    documentType: row.document_type,
    description: row.description,
    receiptUrl: row.receipt_url,
    movementDate: row.movement_date,
    archivedAt: row.archived_at
  };
}

function toRecord(movement: CashMovementView): CashMovementRecord {
  return {
    movementType: movement.movementType,
    account: movement.account,
    destinationAccount: movement.destinationAccount,
    grossAmount: movement.grossAmount,
    netAmount: movement.netAmount,
    vatAmount: movement.vatAmount,
    vatRate: movement.vatRate,
    vatRecoverable: movement.vatRecoverable,
    documentStatus: movement.documentStatus,
    documentType: movement.documentType,
    movementDate: movement.movementDate,
    archivedAt: movement.archivedAt
  };
}

export async function listCashMovements(includeArchived = false): Promise<CashMovementView[]> {
  let movements: CashMovementView[];
  if (!(await isDatabaseAvailable())) {
    movements = fallbackState.cashMovements.map(mapFallback);
  } else {
    const [rows] = await dbPool.query<CashMovementRow[]>("SELECT * FROM cash_movements ORDER BY movement_date DESC, id DESC");
    movements = rows.map(mapRow);
  }
  return movements.filter((movement) => includeArchived || movement.archivedAt === null);
}

function assertBalances(beforeRecords: FinanceRecord[], beforeMovements: CashMovementView[], afterMovements: CashMovementView[]) {
  const before = calculateBalances(beforeRecords, beforeMovements.map(toRecord));
  const after = calculateBalances(beforeRecords, afterMovements.map(toRecord));
  if (after.cash < 0 && after.cash < before.cash) throw new ValidationError("Nakit kasasında yeterli bakiye yok. Önce açılış bakiyesini kaydedin.");
  if (after.bank < 0 && after.bank < before.bank) throw new ValidationError("Banka bakiyesi yetersiz. Önce açılış bakiyesini kaydedin.");
}

export async function createCashMovement(input: CashMovementInput): Promise<CashMovementView> {
  const isTransfer = input.movementType === "TRANSFER";
  const hasFinancialFlow = input.movementType === "OTHER_INCOME" || input.movementType === "OTHER_EXPENSE";
  if (isTransfer && (!input.destinationAccount || input.destinationAccount === input.account)) {
    throw new ValidationError("Aktarım için farklı bir hedef hesap seçin.");
  }
  if (input.account === "HAND_CASH" && !isTransfer) throw new ValidationError("Elden Nakit yalnızca hesap aktarımının kaynak hesabı olabilir.");
  if (!isTransfer && input.destinationAccount) throw new ValidationError("Hedef hesap yalnızca hesap aktarımında kullanılır.");
  if (!hasFinancialFlow && (input.vatRate !== 0 || input.vatRecoverable)) {
    throw new ValidationError("Açılış bakiyesi ve hesap aktarımında KDV kullanılamaz.");
  }

  const split = hasFinancialFlow ? splitVat(input.amount, input.vatRate, input.amountIncludesVat) : { grossAmount: input.amount, netAmount: input.amount, vatAmount: 0 };
  const documentStatus = input.documentStatus ?? (input.movementType === "OTHER_INCOME" ? "PENDING" : input.movementType === "OTHER_EXPENSE" ? (input.receiptUrl ? "DOCUMENTED" : "MISSING") : "UNKNOWN");
  const documentType = input.documentType ?? (input.movementType === "OTHER_INCOME" ? "INVOICE" : input.movementType === "OTHER_EXPENSE" && input.receiptUrl ? "RECEIPT" : "NONE");
  const vatRecoverable = input.movementType === "OTHER_EXPENSE" && documentStatus === "DOCUMENTED" && documentType !== "NONE" && Boolean(input.vatRecoverable);
  const values = {
    ...split,
    movementType: input.movementType,
    account: input.account,
    destinationAccount: input.destinationAccount ?? null,
    vatRate: hasFinancialFlow ? input.vatRate : 0,
    vatRecoverable,
    documentStatus,
    documentType,
    description: input.description.trim(),
    receiptUrl: input.receiptUrl ?? null,
    movementDate: input.movementDate,
    archivedAt: null
  };
  if (!values.description) throw new ValidationError("Açıklama boş olamaz.");

  const [records, current] = await Promise.all([listFinanceRecords(), listCashMovements(true)]);
  const candidate: CashMovementView = { id: -1, ...values };
  assertBalances(records, current, [...current.filter((item) => item.archivedAt === null), candidate]);

  if (!(await isDatabaseAvailable())) {
    const id = Math.max(0, ...fallbackState.cashMovements.map((item) => item.id)) + 1;
    const row: FallbackCashMovement = {
      id,
      movement_type: values.movementType,
      account: values.account,
      destination_account: values.destinationAccount,
      gross_amount: values.grossAmount,
      net_amount: values.netAmount,
      vat_rate: values.vatRate,
      vat_amount: values.vatAmount,
      vat_recoverable: values.vatRecoverable,
      document_status: values.documentStatus,
      document_type: values.documentType,
      description: values.description,
      receipt_url: values.receiptUrl,
      movement_date: values.movementDate,
      archived_at: null,
      created_at: new Date().toISOString()
    };
    fallbackState.cashMovements.push(row);
    return mapFallback(row);
  }

  const [result] = await dbPool.execute<ResultSetHeader>(
    `INSERT INTO cash_movements
      (movement_type, account, destination_account, gross_amount, net_amount, vat_rate, vat_amount, vat_recoverable,
       document_status, document_type, description, receipt_url, movement_date)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [values.movementType, values.account, values.destinationAccount, values.grossAmount, values.netAmount, values.vatRate,
      values.vatAmount, values.vatRecoverable ? 1 : 0, values.documentStatus, values.documentType, values.description,
      values.receiptUrl, values.movementDate]
  );
  const [rows] = await dbPool.execute<CashMovementRow[]>("SELECT * FROM cash_movements WHERE id = ?", [result.insertId]);
  return mapRow(rows[0]);
}

export async function setCashMovementArchived(id: number, archived: boolean): Promise<void> {
  const [records, allMovements] = await Promise.all([listFinanceRecords(), listCashMovements(true)]);
  const current = allMovements.find((movement) => movement.id === id);
  if (!current) throw new NotFoundError("Kasa/banka hareketi bulunamadı.");
  if ((current.archivedAt !== null) === archived) return;
  const changed = allMovements.map((movement) => movement.id === id ? { ...movement, archivedAt: archived ? new Date().toISOString() : null } : movement);
  assertBalances(records, allMovements, changed);

  if (!(await isDatabaseAvailable())) {
    const row = fallbackState.cashMovements.find((movement) => movement.id === id);
    if (row) row.archived_at = archived ? new Date().toISOString() : null;
    return;
  }
  await dbPool.execute(
    "UPDATE cash_movements SET archived_at = CASE WHEN ? THEN COALESCE(archived_at, CURRENT_TIMESTAMP) ELSE NULL END WHERE id = ?",
    [archived, id]
  );
}