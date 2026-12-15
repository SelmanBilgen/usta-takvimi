import { ResultSetHeader, RowDataPacket } from "mysql2";

import { dbPool } from "../../shared/db/pool.js";
import { fallbackState, isDatabaseAvailable, FallbackFinanceTransaction, FallbackProjectTask } from "../../shared/fallback-store.js";
import { NotFoundError, ValidationError } from "../../shared/errors/app-error.js";
import { FinanceDocumentStatus, FinanceDocumentType, FinanceRecord, PaidBy, PaymentMethod, ReimbursementMethod, VatRate, calculateBalances, roundMoney, splitVat } from "./finance.calculations.js";

export type TransactionSource = "ADMIN" | "WORKER" | "CUSTOMER";

export interface FinanceTransactionView {
  id: number;
  direction: "INCOME" | "EXPENSE";
  requestId: number;
  taskId: number | null;
  workerId: number | null;
  paidBy: PaidBy;
  paymentMethod: PaymentMethod;
  vatRate: VatRate;
  grossAmount: number;
  vatAmount: number;
  vatRecoverable: boolean;
  netAmount: number;
  documentStatus: FinanceDocumentStatus;
  documentType: FinanceDocumentType;
  description: string | null;
  receiptUrl: string | null;
  source: TransactionSource;
  needsReview: boolean;
  isWage: boolean;
  transactionDate: string;
  reimbursedAt: string | null;
  reimbursementMethod: ReimbursementMethod | null;
  archivedAt: string | null;
}

export interface TransactionInput {
  direction: "INCOME" | "EXPENSE";
  requestId: number;
  taskId?: number | null;
  workerId?: number | null;
  paidBy: PaidBy;
  paymentMethod: PaymentMethod;
  vatRate: VatRate;
  amount: number;
  amountIncludesVat: boolean;
  description?: string | null;
  receiptUrl?: string | null;
  documentStatus?: FinanceDocumentStatus;
  documentType?: FinanceDocumentType;
  vatRecoverable?: boolean;
  source: TransactionSource;
  needsReview: boolean;
  transactionDate: string;
  isWage?: boolean;
}

export interface TransactionPatch {
  direction?: "INCOME" | "EXPENSE";
  taskId?: number | null;
  paidBy?: PaidBy;
  paymentMethod?: PaymentMethod;
  vatRate?: VatRate;
  amount?: number;
  amountIncludesVat?: boolean;
  description?: string | null;
  transactionDate?: string;
  documentStatus?: FinanceDocumentStatus;
  documentType?: FinanceDocumentType;
  vatRecoverable?: boolean;
  receiptUrl?: string | null;
  needsReview?: boolean;
  archived?: boolean;
}

export interface ProjectView {
  requestId: number;
  clientName: string;
  expertiseName: string;
  status: string;
  startDate: string;
  endDate: string;
  estimatedCost: number;
  contractTotal: number;
  archivedAt: string | null;
  tasks: TaskView[];
}

export interface TaskView {
  id: number;
  requestId: number;
  title: string;
  expertiseId: number | null;
  workerId: number | null;
  estimatedCost: number;
  contractAmount: number;
  dailyRate: number;
  materialBudget: number;
  status: "OPEN" | "COMPLETED";
  completedAt: string | null;
  archivedAt: string | null;
  /** Total budget = wage estimate (estimatedCost) + materialBudget. */
  budgetTotal: number;
  /** Wage payments made so far (EXPENSE rows with isWage). */
  wagePaid: number;
  /** Wage still to pay, capped at zero. */
  wageRemaining: number;
  /** All task expenses: wages plus materials. */
  spent: number;
  budgetStatus: "WITHIN_BUDGET" | "OVER_BUDGET";
}

interface TransactionRow extends RowDataPacket {
  id: number;
  direction: "INCOME" | "EXPENSE";
  request_id: number;
  task_id: number | null;
  worker_id: number | null;
  paid_by: PaidBy;
  payment_method: PaymentMethod;
  vat_rate: number;
  gross_amount: string;
  vat_amount: string;
  net_amount: string;
  document_status: FinanceDocumentStatus;
  document_type: FinanceDocumentType;
  vat_recoverable: number;
  description: string | null;
  receipt_url: string | null;
  source: TransactionSource;
  needs_review: number;
  is_wage: number;
  transaction_date: Date | string;
  reimbursed_at: Date | null;
  reimbursement_method: ReimbursementMethod | null;
  archived_at: Date | null;
}

function toIso(value: Date | string | null): string | null {
  if (!value) return null;
  return value instanceof Date ? value.toISOString() : value;
}

function toDateOnly(value: Date | string): string {
  if (typeof value === "string") return value.slice(0, 10);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${value.getFullYear()}-${pad(value.getMonth() + 1)}-${pad(value.getDate())}`;
}

function mapTransactionRow(row: TransactionRow): FinanceTransactionView {
  return {
    id: row.id,
    direction: row.direction,
    requestId: row.request_id,
    taskId: row.task_id,
    workerId: row.worker_id,
    paidBy: row.paid_by,
    paymentMethod: row.payment_method,
    vatRate: row.vat_rate as VatRate,
    grossAmount: Number(row.gross_amount),
    vatAmount: Number(row.vat_amount),
    vatRecoverable: Boolean(row.vat_recoverable),
    netAmount: Number(row.net_amount),
    documentStatus: row.document_status,
    documentType: row.document_type,
    description: row.description,
    receiptUrl: row.receipt_url,
    source: row.source,
    needsReview: Boolean(row.needs_review),
    isWage: Boolean(row.is_wage),
    transactionDate: toDateOnly(row.transaction_date),
    reimbursedAt: toIso(row.reimbursed_at),
    reimbursementMethod: row.reimbursement_method,
    archivedAt: toIso(row.archived_at)
  };
}

function mapFallbackTransaction(row: FallbackFinanceTransaction): FinanceTransactionView {
  return {
    id: row.id,
    direction: row.direction,
    requestId: row.request_id,
    taskId: row.task_id,
    workerId: row.worker_id,
    paidBy: row.paid_by,
    paymentMethod: row.payment_method,
    vatRate: row.vat_rate,
    grossAmount: row.gross_amount,
    vatAmount: row.vat_amount,
    vatRecoverable: row.vat_recoverable,
    netAmount: row.net_amount,
    documentStatus: row.document_status,
    documentType: row.document_type,
    description: row.description,
    receiptUrl: row.receipt_url,
    source: row.source,
    needsReview: row.needs_review,
    isWage: Boolean(row.is_wage),
    transactionDate: row.transaction_date,
    reimbursedAt: row.reimbursed_at,
    reimbursementMethod: row.reimbursement_method ?? null,
    archivedAt: row.archived_at
  };
}

function toRecord(view: FinanceTransactionView): FinanceRecord {
  return {
    direction: view.direction,
    requestId: view.requestId,
    taskId: view.taskId,
    paidBy: view.paidBy,
    paymentMethod: view.paymentMethod,
    grossAmount: view.grossAmount,
    netAmount: view.netAmount,
    vatAmount: view.vatAmount,
    vatRecoverable: view.vatRecoverable,
    documentStatus: view.documentStatus,
    documentType: view.documentType,
    transactionDate: view.transactionDate,
    reimbursedAt: view.reimbursedAt,
    reimbursementMethod: view.reimbursementMethod,
    archivedAt: view.archivedAt,
    isWage: view.isWage
  };
}

export async function listTransactionViews(): Promise<FinanceTransactionView[]> {
  if (!(await isDatabaseAvailable())) {
    return fallbackState.financeTransactions.map(mapFallbackTransaction);
  }
  const [rows] = await dbPool.query<TransactionRow[]>("SELECT * FROM finance_transactions ORDER BY transaction_date DESC, id DESC");
  return rows.map(mapTransactionRow);
}

export async function getTransactionView(id: number): Promise<FinanceTransactionView> {
  const all = await listTransactionViews();
  const found = all.find((item) => item.id === id);
  if (!found) throw new NotFoundError("Finans kaydı bulunamadı.");
  return found;
}

// Customer payment notices count in reports only after an admin confirms them.
export async function listFinanceRecords(): Promise<FinanceRecord[]> {
  return (await listTransactionViews())
    .filter((item) => !(item.source === "CUSTOMER" && item.needsReview))
    .map(toRecord);
}

export interface CustomerPaymentNotice {
  id: number;
  grossAmount: number;
  paymentMethod: PaymentMethod;
  description: string | null;
  receiptUrl: string | null;
  transactionDate: string;
  confirmed: boolean;
}

export async function listCustomerPaymentNotices(requestId: number): Promise<CustomerPaymentNotice[]> {
  return (await listTransactionViews())
    .filter((item) => item.requestId === requestId && item.direction === "INCOME" && item.source === "CUSTOMER" && item.archivedAt === null)
    .map((item) => ({
      id: item.id,
      grossAmount: item.grossAmount,
      paymentMethod: item.paymentMethod,
      description: item.description,
      receiptUrl: item.receiptUrl,
      transactionDate: item.transactionDate,
      confirmed: !item.needsReview
    }));
}

export interface ProjectExpenseRecord {
  id: number;
  requestId: number;
  transactionDate: string;
  description: string | null;
  grossAmount: number;
  vatAmount: number;
  paidBy: PaidBy;
  paymentMethod: PaymentMethod;
  workerName: string | null;
  receiptUrl: string | null;
  archivedAt: string | null;
}

export async function listProjectExpenseRecords(): Promise<ProjectExpenseRecord[]> {
  const expenses = (await listTransactionViews()).filter((item) => item.direction === "EXPENSE");
  const workerNames = new Map<number, string>();
  if (await isDatabaseAvailable()) {
    const [rows] = await dbPool.query<RowDataPacket[]>("SELECT id, name FROM workers");
    rows.forEach((row) => workerNames.set(Number(row.id), String(row.name)));
  } else {
    fallbackState.workers.forEach((worker) => workerNames.set(worker.id, worker.name));
  }
  return expenses.map((item) => ({
    id: item.id,
    requestId: item.requestId,
    transactionDate: item.transactionDate,
    description: item.description,
    grossAmount: item.grossAmount,
    vatAmount: item.vatAmount,
    paidBy: item.paidBy,
    paymentMethod: item.paymentMethod,
    workerName: item.workerId ? workerNames.get(item.workerId) ?? `Usta #${item.workerId}` : null,
    receiptUrl: item.receiptUrl,
    archivedAt: item.archivedAt
  }));
}

function assertNoOverdraft(before: FinanceRecord[], after: FinanceRecord[]) {
  const previous = calculateBalances(before);
  const next = calculateBalances(after);
  if (next.cash < 0 && next.cash < previous.cash) {
    throw new ValidationError("Nakit kasasında yeterli bakiye yok.");
  }
  if (next.bank < 0 && next.bank < previous.bank) {
    throw new ValidationError("Banka bakiyesi yetersiz.");
  }
}

async function assertNoOverdraftAfterChange(id: number, change: (record: FinanceRecord) => FinanceRecord) {
  const views = await listTransactionViews();
  const before = views.map(toRecord);
  const after = before.map((record, index) => (views[index].id === id ? change(record) : record));
  assertNoOverdraft(before, after);
}

export async function createTransaction(input: TransactionInput): Promise<FinanceTransactionView> {
  const split = splitVat(input.amount, input.vatRate, input.amountIncludesVat);
  const documentStatus = input.documentStatus ?? (input.direction === "INCOME" ? "PENDING" : input.receiptUrl ? "DOCUMENTED" : "MISSING");
  const documentType = input.documentType ?? (input.direction === "INCOME" ? "INVOICE" : input.receiptUrl ? "RECEIPT" : "NONE");
  const values = {
    direction: input.direction,
    requestId: input.requestId,
    taskId: input.direction === "EXPENSE" ? input.taskId ?? null : null,
    workerId: input.workerId ?? null,
    paidBy: input.paidBy,
    paymentMethod: input.paymentMethod,
    vatRate: input.vatRate,
    grossAmount: split.grossAmount,
    vatAmount: split.vatAmount,
    netAmount: split.netAmount,
    description: input.description ?? null,
    receiptUrl: input.receiptUrl ?? null,
    documentStatus,
    documentType,
    vatRecoverable: input.direction === "EXPENSE" && documentStatus === "DOCUMENTED" && documentType !== "NONE" && Boolean(input.vatRecoverable),
    source: input.source,
    needsReview: input.needsReview,
    isWage: input.isWage ?? false,
    transactionDate: input.transactionDate
  };

  const before = await listFinanceRecords();
  const created: FinanceRecord = {
    direction: values.direction,
    requestId: values.requestId,
    taskId: values.taskId,
    paidBy: values.paidBy,
    paymentMethod: values.paymentMethod,
    grossAmount: values.grossAmount,
    netAmount: values.netAmount,
    vatAmount: values.vatAmount,
    vatRecoverable: values.vatRecoverable,
    documentStatus: values.documentStatus,
    documentType: values.documentType,
    transactionDate: values.transactionDate,
    reimbursedAt: null,
    reimbursementMethod: null,
    archivedAt: null,
    isWage: values.isWage
  };
  assertNoOverdraft(before, [...before, created]);

  if (!(await isDatabaseAvailable())) {
    const id = Math.max(0, ...fallbackState.financeTransactions.map((item) => item.id)) + 1;
    fallbackState.financeTransactions.push({
      id,
      direction: values.direction,
      request_id: values.requestId,
      task_id: values.taskId,
      worker_id: values.workerId,
      paid_by: values.paidBy,
      payment_method: values.paymentMethod,
      vat_rate: values.vatRate,
      gross_amount: values.grossAmount,
      vat_amount: values.vatAmount,
      net_amount: values.netAmount,
      document_status: values.documentStatus,
      document_type: values.documentType,
      vat_recoverable: values.vatRecoverable,
      description: values.description,
      receipt_url: values.receiptUrl,
      source: values.source,
      needs_review: values.needsReview,
      is_wage: values.isWage,
      transaction_date: values.transactionDate,
      reimbursed_at: null,
      reimbursement_method: null,
      archived_at: null,
      created_at: new Date().toISOString()
    });
    return getTransactionView(id);
  }

  const [result] = await dbPool.execute<ResultSetHeader>(
    `INSERT INTO finance_transactions
      (direction, request_id, task_id, worker_id, paid_by, payment_method, vat_rate, gross_amount, vat_amount, net_amount,
       description, receipt_url, document_status, document_type, vat_recoverable, source, needs_review, is_wage, transaction_date)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      values.direction, values.requestId, values.taskId, values.workerId, values.paidBy, values.paymentMethod,
      values.vatRate, values.grossAmount, values.vatAmount, values.netAmount, values.description, values.receiptUrl,
      values.documentStatus, values.documentType, values.vatRecoverable ? 1 : 0, values.source, values.needsReview ? 1 : 0,
      values.isWage ? 1 : 0, values.transactionDate
    ]
  );
  return getTransactionView(result.insertId);
}

export async function updateTransaction(id: number, patch: TransactionPatch): Promise<FinanceTransactionView> {
  const current = await getTransactionView(id);
  if (current.reimbursedAt && (patch.amount !== undefined || patch.paidBy !== undefined)) {
    throw new ValidationError("Geri ödemesi yapılmış kayıtın tutarı veya ödeyen bilgisi değiştirilemez.");
  }

  const direction = patch.direction ?? current.direction;
  const vatRate = patch.vatRate ?? current.vatRate;
  const paidBy = patch.paidBy ?? current.paidBy;
  const paymentMethod = patch.paymentMethod ?? current.paymentMethod;
  const taskId = direction === "EXPENSE" ? (patch.taskId !== undefined ? patch.taskId : current.taskId) : null;
  const documentStatus = patch.documentStatus ?? current.documentStatus;
  const documentType = patch.documentType ?? current.documentType;

  let gross = current.grossAmount;
  let vat = current.vatAmount;
  let net = current.netAmount;
  if (patch.amount !== undefined || patch.vatRate !== undefined) {
    const split = splitVat(patch.amount ?? current.grossAmount, vatRate, patch.amount === undefined ? true : patch.amountIncludesVat ?? true);
    gross = split.grossAmount;
    vat = split.vatAmount;
    net = split.netAmount;
  }

  const next = {
    direction,
    taskId,
    paidBy,
    paymentMethod,
    vatRate,
    documentStatus,
    documentType,
    vatRecoverable: direction === "EXPENSE" && documentStatus === "DOCUMENTED" && documentType !== "NONE" && (patch.vatRecoverable ?? current.vatRecoverable),
    receiptUrl: patch.receiptUrl ?? current.receiptUrl,
    grossAmount: gross,
    vatAmount: vat,
    netAmount: net,
    description: patch.description !== undefined ? patch.description : current.description,
    transactionDate: patch.transactionDate ?? current.transactionDate,
    needsReview: patch.needsReview ?? current.needsReview,
    archived: patch.archived !== undefined ? patch.archived : current.archivedAt !== null
  };

  await assertNoOverdraftAfterChange(id, (record) => ({
    ...record,
    direction: next.direction,
    taskId: next.taskId,
    paidBy: next.paidBy,
    paymentMethod: next.paymentMethod,
    grossAmount: next.grossAmount,
    netAmount: next.netAmount,
    vatAmount: next.vatAmount,
    transactionDate: next.transactionDate,
    archivedAt: next.archived ? record.archivedAt ?? new Date().toISOString() : null
  }));

  if (!(await isDatabaseAvailable())) {
    const row = fallbackState.financeTransactions.find((item) => item.id === id);
    if (!row) throw new NotFoundError("Finans kaydı bulunamadı.");
    Object.assign(row, {
      direction: next.direction,
      task_id: next.taskId,
      paid_by: next.paidBy,
      payment_method: next.paymentMethod,
      vat_rate: next.vatRate,
      gross_amount: next.grossAmount,
      vat_amount: next.vatAmount,
      net_amount: next.netAmount,
      document_status: next.documentStatus,
      document_type: next.documentType,
      vat_recoverable: next.vatRecoverable,
      receipt_url: next.receiptUrl,
      description: next.description,
      transaction_date: next.transactionDate,
      needs_review: next.needsReview,
      archived_at: next.archived ? row.archived_at ?? new Date().toISOString() : null
    });
    return getTransactionView(id);
  }

  await dbPool.execute(
    `UPDATE finance_transactions
     SET direction = ?, task_id = ?, paid_by = ?, payment_method = ?, vat_rate = ?, gross_amount = ?, vat_amount = ?,
       net_amount = ?, document_status = ?, document_type = ?, vat_recoverable = ?, receipt_url = ?, description = ?, transaction_date = ?, needs_review = ?,
         archived_at = CASE WHEN ? THEN COALESCE(archived_at, CURRENT_TIMESTAMP) ELSE NULL END
     WHERE id = ?`,
    [
      next.direction, next.taskId, next.paidBy, next.paymentMethod, next.vatRate, next.grossAmount, next.vatAmount,
      next.netAmount, next.documentStatus, next.documentType, next.vatRecoverable ? 1 : 0, next.receiptUrl, next.description,
      next.transactionDate, next.needsReview ? 1 : 0, next.archived, id
    ]
  );
  return getTransactionView(id);
}

export async function reimburseTransaction(id: number, method: ReimbursementMethod): Promise<FinanceTransactionView> {
  const current = await getTransactionView(id);
  if (current.direction !== "EXPENSE" || current.paidBy !== "WORKER") {
    throw new ValidationError("Yalnızca ustanın cebinden ödediği gider geri ödenebilir.");
  }
  if (current.reimbursedAt) {
    throw new ValidationError("Bu gider zaten ustaya ödenmiş.");
  }
  if (current.needsReview) {
    throw new ValidationError("Gider incelenmeden geri ödeme yapılamaz. Önce kaydı inceleyip işaretini kaldırın.");
  }
  await assertNoOverdraftAfterChange(id, (record) => ({
    ...record,
    reimbursedAt: new Date().toISOString(),
    reimbursementMethod: method
  }));

  if (!(await isDatabaseAvailable())) {
    const row = fallbackState.financeTransactions.find((item) => item.id === id);
    if (row) {
      row.reimbursed_at = new Date().toISOString();
      row.reimbursement_method = method;
    }
    return getTransactionView(id);
  }

  await dbPool.execute(
    "UPDATE finance_transactions SET reimbursed_at = CURRENT_TIMESTAMP, reimbursement_method = ? WHERE id = ? AND reimbursed_at IS NULL",
    [method, id]
  );
  return getTransactionView(id);
}

export async function unreimburseTransaction(id: number): Promise<FinanceTransactionView> {
  const current = await getTransactionView(id);
  if (!current.reimbursedAt) {
    throw new ValidationError("Bu gider henüz ustaya ödenmemiş.");
  }

  if (!(await isDatabaseAvailable())) {
    const row = fallbackState.financeTransactions.find((item) => item.id === id);
    if (row) {
      row.reimbursed_at = null;
      row.reimbursement_method = null;
    }
    return getTransactionView(id);
  }

  await dbPool.execute("UPDATE finance_transactions SET reimbursed_at = NULL, reimbursement_method = NULL WHERE id = ?", [id]);
  return getTransactionView(id);
}

export async function listProjectViews(includeArchived: boolean): Promise<ProjectView[]> {
  const transactions = await listFinanceRecords();
  const tasks = await listTaskRows();
  const requests = await listRequestRows();

  return requests
    .filter((request) => includeArchived || request.archivedAt === null)
    .map((request) => ({
      requestId: request.id,
      clientName: request.clientName,
      expertiseName: request.expertiseName,
      status: request.status,
      startDate: request.startDate,
      endDate: request.endDate,
      estimatedCost: request.estimatedCost,
      contractTotal: request.contractTotal,
      archivedAt: request.archivedAt,
      tasks: tasks
        .filter((task) => task.requestId === request.id && (includeArchived || task.archivedAt === null))
        .map((task) => buildTaskView(task, transactions))
    }));
}

export async function getProjectView(requestId: number): Promise<ProjectView> {
  const projects = await listProjectViews(true);
  const found = projects.find((project) => project.requestId === requestId);
  if (!found) throw new NotFoundError("Proje bulunamadı.");
  return found;
}

interface RequestRow {
  id: number;
  clientName: string;
  expertiseName: string;
  status: string;
  startDate: string;
  endDate: string;
  estimatedCost: number;
  contractTotal: number;
  archivedAt: string | null;
}

interface TaskRow {
  id: number;
  requestId: number;
  title: string;
  expertiseId: number | null;
  workerId: number | null;
  estimatedCost: number;
  contractAmount: number;
  dailyRate: number;
  materialBudget: number;
  status: "OPEN" | "COMPLETED";
  completedAt: string | null;
  archivedAt: string | null;
}

function buildTaskView(task: TaskRow, records: FinanceRecord[]): TaskView {
  const expenses = records.filter((record) => record.taskId === task.id && record.archivedAt === null && record.direction === "EXPENSE");
  const spent = roundMoney(expenses.reduce((total, r) => total + r.grossAmount, 0));
  const wagePaid = roundMoney(expenses.filter((r) => r.isWage).reduce((total, r) => total + r.grossAmount, 0));
  const budgetTotal = roundMoney(task.estimatedCost + task.materialBudget);
  return {
    id: task.id,
    requestId: task.requestId,
    title: task.title,
    expertiseId: task.expertiseId,
    workerId: task.workerId,
    estimatedCost: task.estimatedCost,
    contractAmount: task.contractAmount,
    dailyRate: task.dailyRate,
    materialBudget: task.materialBudget,
    status: task.status,
    completedAt: task.completedAt,
    archivedAt: task.archivedAt,
    budgetTotal,
    wagePaid,
    wageRemaining: roundMoney(Math.max(0, task.estimatedCost - wagePaid)),
    spent,
    budgetStatus: budgetTotal > 0 && spent > budgetTotal ? "OVER_BUDGET" : "WITHIN_BUDGET"
  };
}

async function listRequestRows(): Promise<RequestRow[]> {
  if (!(await isDatabaseAvailable())) {
    return fallbackState.requests.map((request) => ({
      id: request.id,
      clientName: fallbackState.clients.find((client) => client.id === request.client_id)?.company_or_name ?? "Müşteri",
      expertiseName: fallbackState.expertises.find((expertise) => expertise.id === request.expertise_id)?.name ?? "Uzmanlık",
      status: request.status,
      startDate: request.start_date,
      endDate: request.end_date,
      estimatedCost: request.estimated_cost,
      contractTotal: request.contract_total,
      archivedAt: request.archived_at
    }));
  }

  const [rows] = await dbPool.query<RowDataPacket[]>(
    `SELECT r.id, c.company_or_name AS clientName, e.name AS expertiseName, r.status,
            DATE_FORMAT(r.start_date, '%Y-%m-%d') AS startDate, DATE_FORMAT(r.end_date, '%Y-%m-%d') AS endDate,
            r.estimated_cost AS estimatedCost, r.contract_total AS contractTotal, r.archived_at AS archivedAt
     FROM requests r
     JOIN clients c ON c.id = r.client_id
     JOIN expertises e ON e.id = r.expertise_id
     ORDER BY r.created_at DESC`
  );
  return rows.map((row) => ({
    id: row.id,
    clientName: row.clientName,
    expertiseName: row.expertiseName,
    status: row.status,
    startDate: row.startDate,
    endDate: row.endDate,
    estimatedCost: Number(row.estimatedCost),
    contractTotal: Number(row.contractTotal),
    archivedAt: toIso(row.archivedAt)
  }));
}

async function listTaskRows(): Promise<TaskRow[]> {
  if (!(await isDatabaseAvailable())) {
    return fallbackState.projectTasks.map((task: FallbackProjectTask) => ({
      id: task.id,
      requestId: task.request_id,
      title: task.title,
      expertiseId: task.expertise_id,
      workerId: task.worker_id,
      estimatedCost: task.estimated_cost,
      contractAmount: task.contract_amount,
      dailyRate: task.daily_rate,
      materialBudget: task.material_budget,
      status: task.status,
      completedAt: task.completed_at,
      archivedAt: task.archived_at
    }));
  }

  const [rows] = await dbPool.query<RowDataPacket[]>(
    `SELECT id, request_id AS requestId, title, expertise_id AS expertiseId, worker_id AS workerId,
            estimated_cost AS estimatedCost,
            contract_amount AS contractAmount, daily_rate AS dailyRate, material_budget AS materialBudget,
            status, completed_at AS completedAt, archived_at AS archivedAt
     FROM project_tasks ORDER BY id ASC`
  );
  return rows.map((row) => ({
    id: row.id,
    requestId: row.requestId,
    title: row.title,
    expertiseId: row.expertiseId,
    workerId: row.workerId,
    estimatedCost: Number(row.estimatedCost),
    contractAmount: Number(row.contractAmount),
    dailyRate: Number(row.dailyRate),
    materialBudget: Number(row.materialBudget),
    status: row.status,
    completedAt: toIso(row.completedAt),
    archivedAt: toIso(row.archivedAt)
  }));
}

export async function listTaskViewsForRequest(requestId: number, includeArchived = false): Promise<TaskView[]> {
  const records = await listFinanceRecords();
  const tasks = await listTaskRows();
  return tasks
    .filter((task) => task.requestId === requestId && (includeArchived || task.archivedAt === null))
    .map((task) => buildTaskView(task, records));
}

export async function getTaskBasic(taskId: number): Promise<TaskRow> {
  const task = (await listTaskRows()).find((item) => item.id === taskId);
  if (!task) throw new NotFoundError("Görev bulunamadı.");
  return task;
}

/**
 * Records a wage payment to the task's worker as a company-paid expense. Defaults to the
 * wage still owed (estimatedCost minus wages already paid).
 */
export async function createWagePayment(
  taskId: number,
  input: { paymentMethod: PaymentMethod; amount?: number; transactionDate: string }
): Promise<FinanceTransactionView> {
  const task = await getTaskBasic(taskId);
  if (task.workerId === null || task.dailyRate <= 0) {
    throw new ValidationError("Bu görevde günlük ücreti tanımlı bir usta yok.");
  }
  const records = await listFinanceRecords();
  const wagePaid = roundMoney(
    records
      .filter((r) => r.taskId === task.id && r.archivedAt === null && r.direction === "EXPENSE" && r.isWage)
      .reduce((total, r) => total + r.grossAmount, 0)
  );
  const remaining = roundMoney(Math.max(0, task.estimatedCost - wagePaid));
  const amount = input.amount ?? remaining;
  if (amount <= 0) throw new ValidationError("Ödenecek usta ücreti kalmadı.");

  return createTransaction({
    direction: "EXPENSE",
    requestId: task.requestId,
    taskId: task.id,
    workerId: task.workerId,
    paidBy: "COMPANY",
    paymentMethod: input.paymentMethod,
    vatRate: 0,
    amount,
    amountIncludesVat: true,
    description: "Usta ücreti",
    source: "ADMIN",
    needsReview: false,
    isWage: true,
    transactionDate: input.transactionDate
  });
}

export async function updateTask(taskId: number, patch: { title?: string; estimatedCost?: number; contractAmount?: number; completed?: boolean; archived?: boolean }) {
  const current = await getTaskBasic(taskId);
  const completed = patch.completed ?? current.status === "COMPLETED";
  const next = {
    title: patch.title ?? current.title,
    estimatedCost: patch.estimatedCost ?? current.estimatedCost,
    contractAmount: patch.contractAmount ?? current.contractAmount,
    status: completed ? "COMPLETED" : "OPEN",
    completedAt: completed ? current.completedAt ?? new Date().toISOString() : null,
    archived: patch.archived ?? current.archivedAt !== null
  } as const;

  if (!(await isDatabaseAvailable())) {
    const row = fallbackState.projectTasks.find((task) => task.id === taskId);
    if (!row) throw new NotFoundError("Görev bulunamadı.");
    Object.assign(row, {
      title: next.title,
      estimated_cost: next.estimatedCost,
      contract_amount: next.contractAmount,
      status: next.status,
      completed_at: next.completedAt,
      archived_at: next.archived ? row.archived_at ?? new Date().toISOString() : null
    });
  } else {
    await dbPool.execute(
      `UPDATE project_tasks
       SET title = ?, estimated_cost = ?, contract_amount = ?, status = ?,
           completed_at = ?, archived_at = CASE WHEN ? THEN COALESCE(archived_at, CURRENT_TIMESTAMP) ELSE NULL END
       WHERE id = ?`,
      [
        next.title,
        next.estimatedCost,
        next.contractAmount,
        next.status,
        next.completedAt ? new Date(next.completedAt).toISOString().slice(0, 19).replace("T", " ") : null,
        next.archived,
        taskId
      ]
    );
  }

  await syncRequestStatusFromTasks(current.requestId);
}

/**
 * Keeps the project status in step with its tasks: when every active task is completed the
 * project becomes COMPLETED; reopening a task moves a COMPLETED project back to ASSIGNED.
 */
export async function syncRequestStatusFromTasks(requestId: number): Promise<void> {
  const active = (await listTaskRows()).filter((task) => task.requestId === requestId && task.archivedAt === null);
  if (active.length === 0) return;

  const allDone = active.every((task) => task.status === "COMPLETED");

  if (!(await isDatabaseAvailable())) {
    const request = fallbackState.requests.find((item) => item.id === requestId);
    if (!request || request.status === "CANCELED") return;
    if (allDone && request.status !== "COMPLETED") request.status = "COMPLETED";
    if (!allDone && request.status === "COMPLETED") request.status = "ASSIGNED";
    return;
  }

  await dbPool.execute(
    `UPDATE requests SET status = CASE
       WHEN ? AND status <> 'CANCELED' THEN 'COMPLETED'
       WHEN NOT ? AND status = 'COMPLETED' THEN 'ASSIGNED'
       ELSE status END
     WHERE id = ?`,
    [allDone ? 1 : 0, allDone ? 1 : 0, requestId]
  );
}

export async function updateProject(requestId: number, patch: { estimatedCost?: number; contractTotal?: number; archived?: boolean }) {
  if (!(await isDatabaseAvailable())) {
    const request = fallbackState.requests.find((item) => item.id === requestId);
    if (!request) throw new NotFoundError("Proje bulunamadı.");
    if (patch.estimatedCost !== undefined) request.estimated_cost = patch.estimatedCost;
    if (patch.contractTotal !== undefined) request.contract_total = patch.contractTotal;
    if (patch.archived !== undefined) request.archived_at = patch.archived ? request.archived_at ?? new Date().toISOString() : null;
    return;
  }

  const [rows] = await dbPool.query<RowDataPacket[]>("SELECT id FROM requests WHERE id = ?", [requestId]);
  if (rows.length === 0) throw new NotFoundError("Proje bulunamadı.");
  await dbPool.execute(
    `UPDATE requests
     SET estimated_cost = COALESCE(?, estimated_cost),
         contract_total = COALESCE(?, contract_total),
         archived_at = CASE WHEN ? IS NULL THEN archived_at WHEN ? THEN COALESCE(archived_at, CURRENT_TIMESTAMP) ELSE NULL END
     WHERE id = ?`,
    [
      patch.estimatedCost ?? null,
      patch.contractTotal ?? null,
      patch.archived === undefined ? null : patch.archived ? 1 : 0,
      patch.archived ? 1 : 0,
      requestId
    ]
  );
}

export async function getCustomerFinanceTotals(requestId: number, contractTotal: number) {
  const records = await listFinanceRecords();
  const paidTotal = roundMoney(records.filter((r) => r.requestId === requestId && r.direction === "INCOME" && r.archivedAt === null).reduce((t, r) => t + r.grossAmount, 0));
  return { contractTotal, paidTotal };
}
