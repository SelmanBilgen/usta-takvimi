import { NextFunction, Request, Response, Router } from "express";
import { RowDataPacket } from "mysql2";
import { z } from "zod";

import { verifyAccessToken } from "../../shared/auth-token.js";
import { UnauthorizedError, ValidationError } from "../../shared/errors/app-error.js";
import { fallbackState, isDatabaseAvailable } from "../../shared/fallback-store.js";
import { dbPool } from "../../shared/db/pool.js";
import { receiptUpload, saveReceipt } from "../../shared/receipt-upload.js";
import { createTransaction, listTaskViewsForRequest, listTransactionViews } from "../finance/finance.repository.js";
import { parseInput } from "../finance/finance.routes.js";

export const workerExpenseRouter = Router();

const idSchema = z.coerce.number().int().positive();
const expenseFormSchema = z.object({
  requestId: idSchema,
  amount: z.coerce.number().positive().max(100_000_000).multipleOf(0.01),
  paymentMethod: z.enum(["CASH", "BANK_TRANSFER", "CARD"]).default("CASH"),
  description: z.string().trim().max(500).optional().default("")
});

function workerIdFrom(req: Request): number {
  const authorization = req.headers.authorization;
  const identity = authorization?.startsWith("Bearer ")
    ? verifyAccessToken(authorization.slice("Bearer ".length).trim())
    : null;
  if (identity?.role !== "worker" || typeof identity.workerId !== "number") {
    throw new UnauthorizedError("Worker authentication required");
  }
  return identity.workerId;
}

async function isAssignedToRequest(workerId: number, requestId: number): Promise<boolean> {
  if (!(await isDatabaseAvailable())) {
    return fallbackState.assignments.some((item) => item.worker_id === workerId && item.request_id === requestId);
  }
  const [rows] = await dbPool.execute<RowDataPacket[]>(
    "SELECT id FROM assignments WHERE worker_id = ? AND request_id = ? LIMIT 1",
    [workerId, requestId]
  );
  return rows.length > 0;
}

// Workers see only their own task budgets; contract amounts are never exposed.
workerExpenseRouter.get("/expense-projects", async (req, res, next) => {
  try {
    const workerId = workerIdFrom(req);
    const requestIds = await assignedRequestIds(workerId);
    const projects = await Promise.all(
      requestIds.map(async (requestId) => ({
        requestId,
        tasks: (await listTaskViewsForRequest(requestId))
          .filter((task) => task.workerId === workerId)
          .map((task) => ({
            id: task.id,
            title: task.title,
            estimatedCost: task.budgetTotal,
            spent: task.spent,
            budgetStatus: task.budgetStatus,
            status: task.status
          }))
      }))
    );
    res.json({ projects });
  } catch (error) {
    next(error);
  }
});

workerExpenseRouter.get("/expenses", async (req, res, next) => {
  try {
    const workerId = workerIdFrom(req);
    const expenses = (await listTransactionViews())
      .filter((item) => item.workerId === workerId && item.direction === "EXPENSE")
      .map((item) => ({
        id: item.id,
        requestId: item.requestId,
        taskId: item.taskId,
        amount: item.grossAmount,
        paymentMethod: item.paymentMethod,
        description: item.description,
        receiptUrl: item.receiptUrl,
        transactionDate: item.transactionDate,
        reimbursed: item.reimbursedAt !== null
      }));
    res.json({ expenses });
  } catch (error) {
    next(error);
  }
});

workerExpenseRouter.post("/expenses", receiptUpload.single("receipt"), async (req: Request, res: Response, next: NextFunction) => {
  try {
    const workerId = workerIdFrom(req);
    const receipt = req.file;

    const input = parseInput(expenseFormSchema, req.body);
    if (!(await isAssignedToRequest(workerId, input.requestId))) {
      throw new ValidationError("Bu proje size atanmamış.");
    }
    // The expense belongs to the worker's own task for the project, which is created by the assignment.
    const ownTask = (await listTaskViewsForRequest(input.requestId)).find((task) => task.workerId === workerId);

    const receiptUrl = await saveReceipt(receipt);

    const transaction = await createTransaction({
      direction: "EXPENSE",
      requestId: input.requestId,
      taskId: ownTask?.id ?? null,
      workerId,
      paidBy: "WORKER",
      paymentMethod: input.paymentMethod,
      vatRate: 0,
      amount: input.amount,
      amountIncludesVat: true,
      description: input.description || null,
      receiptUrl,
      source: "WORKER",
      needsReview: true,
      transactionDate: new Date().toISOString().slice(0, 10)
    });
    res.status(201).json({ transaction });
  } catch (error) {
    next(error);
  }
});

async function assignedRequestIds(workerId: number): Promise<number[]> {
  if (!(await isDatabaseAvailable())) {
    return [...new Set(fallbackState.assignments.filter((item) => item.worker_id === workerId).map((item) => item.request_id))];
  }
  const [rows] = await dbPool.execute<RowDataPacket[]>(
    "SELECT DISTINCT request_id AS requestId FROM assignments WHERE worker_id = ?",
    [workerId]
  );
  return rows.map((row) => Number(row.requestId));
}
