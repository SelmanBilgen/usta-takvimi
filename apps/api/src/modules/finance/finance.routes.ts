import { Router } from "express";
import { z } from "zod";

import { ValidationError } from "../../shared/errors/app-error.js";
import { receiptUpload, saveReceipt } from "../../shared/receipt-upload.js";
import { CashAccount, CashMovementType, FinanceDocumentStatus, FinanceDocumentType, VatRate, calculateBalances, calculateMonthlySummary, calculateMonthlyVat, calculateProjectProfitability, roundMoney } from "./finance.calculations.js";
import { createCashMovement, listCashMovements, setCashMovementArchived } from "./cash-movements.repository.js";
import {
  createTransaction,
  createWagePayment,
  getProjectView,
  listFinanceRecords,
  listProjectViews,
  reimburseTransaction,
  unreimburseTransaction,
  updateProject,
  updateTask,
  updateTransaction,
  listTransactionViews
} from "./finance.repository.js";
import { buildMonthlyReportJson, buildMonthlyReportPdf, buildMonthlyReportXlsx } from "./finance.reports.js";

export const financeRouter = Router();

const idSchema = z.coerce.number().int().positive();
const monthSchema = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Ay YYYY-MM biçiminde olmalı");
const moneySchema = z.number().min(0).max(100_000_000).multipleOf(0.01);
const amountSchema = moneySchema.refine((value) => value > 0, "Tutar sıfırdan büyük olmalı");
const vatRateSchema = z.union([z.literal(0), z.literal(1), z.literal(10), z.literal(20)]);
const documentStatusSchema = z.enum(["PENDING", "DOCUMENTED", "MISSING", "UNKNOWN"]);
const documentTypeSchema = z.enum(["INVOICE", "RECEIPT", "BANK_RECEIPT", "OTHER", "NONE"]);
const paidBySchema = z.enum(["COMPANY", "WORKER"]);
const paymentMethodSchema = z.enum(["CASH", "BANK_TRANSFER", "CARD"]);
const booleanQuery = z.enum(["true", "false"]).optional().transform((value) => value === "true");
const reimbursePaySchema = z.object({ method: z.enum(["CASH", "BANK_TRANSFER"]) });

// Multipart form fields arrive as strings; JSON requests keep their native types.
export function numericField<T extends z.ZodTypeAny>(schema: T) {
  return z.preprocess((value) => (typeof value === "string" && value.trim() !== "" ? Number(value) : value), schema);
}
const formBoolean = z.preprocess((value) => (value === "true" ? true : value === "false" ? false : value), z.boolean());

const transactionCreateSchema = z
  .object({
    direction: z.enum(["INCOME", "EXPENSE"]),
    requestId: idSchema,
    taskId: idSchema.nullable().optional(),
    workerId: idSchema.nullable().optional(),
    paidBy: paidBySchema.default("COMPANY"),
    paymentMethod: paymentMethodSchema,
    vatRate: numericField(vatRateSchema),
    amount: numericField(amountSchema),
    amountIncludesVat: formBoolean.default(false),
    documentStatus: documentStatusSchema.optional(),
    documentType: documentTypeSchema.optional(),
    vatRecoverable: formBoolean.optional(),
    description: z.string().trim().max(500).optional().nullable(),
    transactionDate: z.string().date()
  })
  .superRefine((value, ctx) => {
    if (value.direction === "INCOME" && value.taskId) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Gelir kayıtları bir göreve bağlanamaz.", path: ["taskId"] });
    }
    if (value.vatRecoverable && (value.direction !== "EXPENSE" || value.documentStatus !== "DOCUMENTED" || value.documentType === "NONE")) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: "İndirilebilir KDV için gider belgesi belgeli olarak işaretlenmelidir.", path: ["vatRecoverable"] });
    }
  });

const transactionPatchSchema = z.object({
  direction: z.enum(["INCOME", "EXPENSE"]).optional(),
  taskId: z.preprocess((value) => value === "" ? null : value, idSchema.nullable().optional()),
  paidBy: paidBySchema.optional(),
  paymentMethod: paymentMethodSchema.optional(),
  vatRate: numericField(vatRateSchema).optional(),
  amount: numericField(moneySchema).optional(),
  amountIncludesVat: formBoolean.optional(),
  documentStatus: documentStatusSchema.optional(),
  documentType: documentTypeSchema.optional(),
  vatRecoverable: z.boolean().optional(),
  description: z.string().trim().max(500).nullable().optional(),
  transactionDate: z.string().date().optional(),
  needsReview: z.boolean().optional(),
  archived: z.boolean().optional()
});

const projectPatchSchema = z.object({
  estimatedCost: moneySchema.optional(),
  contractTotal: moneySchema.optional(),
  archived: z.boolean().optional()
});

const taskPatchSchema = z.object({
  title: z.string().trim().min(2).max(180).optional(),
  estimatedCost: moneySchema.optional(),
  contractAmount: moneySchema.optional(),
  completed: z.boolean().optional(),
  archived: z.boolean().optional()
});

export function parseInput<T extends z.ZodTypeAny>(schema: T, data: unknown): z.infer<T> {
  const result = schema.safeParse(data);
  if (!result.success) {
    throw new ValidationError(result.error.issues.map((issue) => issue.message).join("; "));
  }
  return result.data;
}

function currentMonth(): string {
  return new Date().toISOString().slice(0, 7);
}

function currentDate(): string {
  return new Date().toISOString().slice(0, 10);
}


const cashMovementSchema = z.object({
  movementType: z.enum(["OPENING_BALANCE", "OTHER_INCOME", "OTHER_EXPENSE", "TRANSFER"]),
  account: z.enum(["CASH", "HAND_CASH", "BANK"]),
  destinationAccount: z.preprocess((value) => value === "" ? null : value, z.enum(["CASH", "BANK"]).nullable().optional()),
  amount: numericField(amountSchema),
  amountIncludesVat: formBoolean.default(true),
  vatRate: numericField(vatRateSchema).default(0),
  vatRecoverable: formBoolean.default(false),
  documentStatus: documentStatusSchema.optional(),
  documentType: documentTypeSchema.optional(),
  description: z.string().trim().min(1).max(500),
  movementDate: z.string().date()
}).superRefine((value, ctx) => {
  const isTransfer = value.movementType === "TRANSFER";
  const hasFinancialFlow = value.movementType === "OTHER_INCOME" || value.movementType === "OTHER_EXPENSE";
  if (isTransfer && (!value.destinationAccount || value.destinationAccount === value.account)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Aktarım için farklı bir hedef hesap seçin.", path: ["destinationAccount"] });
  }
  if (!isTransfer && value.destinationAccount) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Hedef hesap yalnızca hesap aktarımında kullanılır.", path: ["destinationAccount"] });
  }
  if (value.account === "HAND_CASH" && !isTransfer) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Elden Nakit yalnızca aktarımın kaynak hesabı olabilir.", path: ["account"] });
  }
  if (!hasFinancialFlow && (value.vatRate !== 0 || value.vatRecoverable)) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "Açılış bakiyesi ve hesap aktarımında KDV kullanılamaz.", path: ["vatRate"] });
  }
  if (value.vatRecoverable && (value.movementType !== "OTHER_EXPENSE" || value.documentStatus !== "DOCUMENTED" || value.documentType === "NONE")) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: "İndirilebilir KDV için belgeli bir gider seçilmelidir.", path: ["vatRecoverable"] });
  }
});

function monthRange(startMonth: string, endMonth: string): string[] {
  const [startYear, startNumber] = startMonth.split("-").map(Number);
  const [endYear, endNumber] = endMonth.split("-").map(Number);
  const start = startYear * 12 + startNumber - 1;
  const end = endYear * 12 + endNumber - 1;
  if (end < start) throw new ValidationError("Dönem bitişi başlangıçtan önce olamaz.");
  if (end - start > 35) throw new ValidationError("Tek seferde en fazla 36 aylık dönem görüntülenebilir.");
  return Array.from({ length: end - start + 1 }, (_value, index) => {
    const serialMonth = start + index;
    return `${Math.floor(serialMonth / 12)}-${String((serialMonth % 12) + 1).padStart(2, "0")}`;
  });
}

function monthAfter(month: string): string {
  const [year, monthNumber] = month.split("-").map(Number);
  if (monthNumber === 12) return `${year + 1}-01-01`;
  return `${year}-${String(monthNumber + 1).padStart(2, "0")}-01`;
}

financeRouter.get("/summary", async (req, res, next) => {
  try {
    const month = parseInput(monthSchema.optional(), req.query.month) ?? currentMonth();
    const startMonth = parseInput(monthSchema.optional(), req.query.startMonth) ?? month;
    const endMonth = parseInput(monthSchema.optional(), req.query.endMonth) ?? month;
    const months = monthRange(startMonth, endMonth);
    const [records, movements] = await Promise.all([listFinanceRecords(), listCashMovements(true)]);
    const period = months.map((periodMonth) => {
      const monthStart = `${periodMonth}-01`;
      const nextMonthStart = monthAfter(periodMonth);
      const openingBalances = calculateBalances(
        records.filter((record) => record.transactionDate < monthStart),
        movements.filter((movement) => movement.movementDate < monthStart)
      );
      const closingBalances = calculateBalances(
        records.filter((record) => record.transactionDate < nextMonthStart),
        movements.filter((movement) => movement.movementDate < nextMonthStart)
      );
      const movementRows = movements.filter((movement) => movement.movementDate.startsWith(periodMonth) && !movement.archivedAt);
      const monthRecords = records.filter((record) => record.transactionDate.startsWith(periodMonth) && record.archivedAt === null);
      const summary = calculateMonthlySummary(records, periodMonth, movementRows);
      return {
        month: periodMonth,
        openingBalances,
        closingBalances,
        projectIncome: roundMoney(monthRecords.filter((record) => record.direction === "INCOME").reduce((total, record) => total + record.grossAmount, 0)),
        projectExpense: roundMoney(monthRecords.filter((record) => record.direction === "EXPENSE").reduce((total, record) => total + record.grossAmount, 0)),
        otherIncome: summary.otherIncome,
        otherExpense: summary.otherExpense,
        transferTotal: movementRows.filter((movement) => movement.movementType === "TRANSFER").reduce((total, movement) => total + movement.grossAmount, 0),
        openingBalanceAdded: movementRows.filter((movement) => movement.movementType === "OPENING_BALANCE").reduce((total, movement) => total + movement.grossAmount, 0),
        monthlyVat: calculateMonthlyVat(records, periodMonth, movementRows)
      };
    });
    res.json({
      balances: calculateBalances(records, movements),
      monthlyVat: calculateMonthlyVat(records, endMonth, movements),
      monthlySummary: calculateMonthlySummary(records, endMonth, movements),
      period: { startMonth, endMonth, months: period }
    });
  } catch (error) {
    next(error);
  }
});

financeRouter.get("/cash-movements", async (req, res, next) => {
  try {
    const includeArchived = parseInput(booleanQuery, req.query.includeArchived);
    res.json({ movements: await listCashMovements(includeArchived) });
  } catch (error) {
    next(error);
  }
});

financeRouter.post("/cash-movements", receiptUpload.single("receipt"), async (req, res, next) => {
  try {
    const input = parseInput(cashMovementSchema, req.body);
    const receiptUrl = await saveReceipt(req.file);
    const movement = await createCashMovement({
      movementType: input.movementType as CashMovementType,
      account: input.account as CashAccount,
      destinationAccount: input.destinationAccount,
      amount: input.amount,
      amountIncludesVat: input.amountIncludesVat,
      vatRate: input.vatRate as VatRate,
      vatRecoverable: input.vatRecoverable,
      documentStatus: input.documentStatus as FinanceDocumentStatus | undefined,
      documentType: input.documentType as FinanceDocumentType | undefined,
      description: input.description,
      receiptUrl,
      movementDate: input.movementDate
    });
    res.status(201).json({ movement });
  } catch (error) {
    next(error);
  }
});

financeRouter.patch("/cash-movements/:id", async (req, res, next) => {
  try {
    const id = parseInput(idSchema, req.params.id);
    const body = parseInput(z.object({ archived: z.boolean() }), req.body);
    await setCashMovementArchived(id, body.archived);
    res.status(204).end();
  } catch (error) {
    next(error);
  }
});

financeRouter.get("/transactions", async (req, res, next) => {
  try {
    const includeArchived = parseInput(booleanQuery, req.query.includeArchived);
    const transactions = await listTransactionViews();
    res.json({ transactions: transactions.filter((item) => includeArchived || item.archivedAt === null) });
  } catch (error) {
    next(error);
  }
});

financeRouter.post("/transactions", receiptUpload.single("receipt"), async (req, res, next) => {
  try {
    const input = parseInput(transactionCreateSchema, req.body);
    if (input.direction === "INCOME" && input.paidBy === "WORKER") {
      throw new ValidationError("Gelir kaydı ustanın cebinden ödenemez.");
    }
    const receiptUrl = await saveReceipt(req.file);
    const transaction = await createTransaction({
      direction: input.direction,
      requestId: input.requestId,
      taskId: input.taskId ?? null,
      workerId: input.workerId ?? null,
      paidBy: input.paidBy,
      paymentMethod: input.paymentMethod,
      vatRate: input.vatRate,
      amount: input.amount,
      amountIncludesVat: input.amountIncludesVat,
      documentStatus: input.documentStatus,
      documentType: input.documentType,
      vatRecoverable: input.vatRecoverable,
      description: input.description ?? null,
      receiptUrl,
      source: "ADMIN",
      needsReview: false,
      transactionDate: input.transactionDate
    });
    res.status(201).json({ transaction });
  } catch (error) {
    next(error);
  }
});

financeRouter.patch("/transactions/:id", receiptUpload.single("receipt"), async (req, res, next) => {
  try {
    const id = parseInput(idSchema, req.params.id);
    const patch = parseInput(transactionPatchSchema, req.body);
    const receiptUrl = await saveReceipt(req.file);
    res.json({ transaction: await updateTransaction(id, { ...patch, ...(receiptUrl ? { receiptUrl } : {}) }) });
  } catch (error) {
    next(error);
  }
});

financeRouter.post("/transactions/:id/reimburse", async (req, res, next) => {
  try {
    const id = parseInput(idSchema, req.params.id);
    const body = parseInput(reimbursePaySchema, req.body);
    res.json({ transaction: await reimburseTransaction(id, body.method) });
  } catch (error) {
    next(error);
  }
});

financeRouter.post("/transactions/:id/unreimburse", async (req, res, next) => {
  try {
    const id = parseInput(idSchema, req.params.id);
    res.json({ transaction: await unreimburseTransaction(id) });
  } catch (error) {
    next(error);
  }
});

financeRouter.get("/projects", async (req, res, next) => {
  try {
    const includeArchived = parseInput(booleanQuery, req.query.includeArchived);
    const records = await listFinanceRecords();
    const projects = (await listProjectViews(includeArchived)).map((project) => ({
      ...project,
      profitability: calculateProjectProfitability(records, project.requestId)
    }));
    res.json({ projects });
  } catch (error) {
    next(error);
  }
});

financeRouter.get("/projects/:requestId", async (req, res, next) => {
  try {
    const requestId = parseInput(idSchema, req.params.requestId);
    const project = await getProjectView(requestId);
    const records = await listFinanceRecords();
    res.json({ project: { ...project, profitability: calculateProjectProfitability(records, requestId) } });
  } catch (error) {
    next(error);
  }
});

financeRouter.patch("/projects/:requestId", async (req, res, next) => {
  try {
    const requestId = parseInput(idSchema, req.params.requestId);
    const patch = parseInput(projectPatchSchema, req.body);
    await updateProject(requestId, patch);
    res.json({ project: await getProjectView(requestId) });
  } catch (error) {
    next(error);
  }
});

financeRouter.patch("/tasks/:taskId", async (req, res, next) => {
  try {
    const taskId = parseInput(idSchema, req.params.taskId);
    const patch = parseInput(taskPatchSchema, req.body);
    await updateTask(taskId, patch);
    res.json({ project: await findProjectByTask(taskId) });
  } catch (error) {
    next(error);
  }
});

const wagePaymentSchema = z.object({
  method: paymentMethodSchema.refine((value) => value !== "CARD", "Usta ücreti nakit veya banka ile ödenir"),
  amount: amountSchema.optional(),
  transactionDate: z.string().date().optional()
});

financeRouter.post("/tasks/:taskId/wage-payments", async (req, res, next) => {
  try {
    const taskId = parseInput(idSchema, req.params.taskId);
    const body = parseInput(wagePaymentSchema, req.body);
    const transaction = await createWagePayment(taskId, {
      paymentMethod: body.method,
      amount: body.amount,
      transactionDate: body.transactionDate ?? currentDate()
    });
    res.status(201).json({ transaction, project: await findProjectByTask(taskId) });
  } catch (error) {
    next(error);
  }
});

async function findProjectByTask(taskId: number) {
  const projects = await listProjectViews(true);
  return projects.find((project) => project.tasks.some((task) => task.id === taskId)) ?? null;
}

financeRouter.get("/reports/monthly", async (req, res, next) => {
  try {
    const month = parseInput(monthSchema, req.query.month ?? currentMonth());
    res.json(await buildMonthlyReportJson(month));
  } catch (error) {
    next(error);
  }
});

financeRouter.get("/reports/monthly.pdf", async (req, res, next) => {
  try {
    const month = parseInput(monthSchema, req.query.month ?? currentMonth());
    const pdf = await buildMonthlyReportPdf(await buildMonthlyReportJson(month));
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="gelir-gider-${month}.pdf"`);
    res.send(pdf);
  } catch (error) {
    next(error);
  }
});

financeRouter.get("/reports/monthly.xlsx", async (req, res, next) => {
  try {
    const month = parseInput(monthSchema, req.query.month ?? currentMonth());
    const xlsx = await buildMonthlyReportXlsx(await buildMonthlyReportJson(month));
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", `attachment; filename="gelir-gider-${month}.xlsx"`);
    res.send(xlsx);
  } catch (error) {
    next(error);
  }
});
