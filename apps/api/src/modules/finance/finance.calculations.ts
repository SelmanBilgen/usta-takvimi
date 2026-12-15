export const VAT_RATES = [0, 1, 10, 20] as const;
export type VatRate = (typeof VAT_RATES)[number];

export type FinanceDirection = "INCOME" | "EXPENSE";
export type PaidBy = "COMPANY" | "WORKER";
export type PaymentMethod = "CASH" | "BANK_TRANSFER" | "CARD";
export type ReimbursementMethod = "CASH" | "BANK_TRANSFER";
export type FinanceDocumentStatus = "PENDING" | "DOCUMENTED" | "MISSING" | "UNKNOWN";
export type FinanceDocumentType = "INVOICE" | "RECEIPT" | "BANK_RECEIPT" | "OTHER" | "NONE";
export type CashAccount = "CASH" | "HAND_CASH" | "BANK";
export type CashDestinationAccount = "CASH" | "BANK";
export type CashMovementType = "OPENING_BALANCE" | "OTHER_INCOME" | "OTHER_EXPENSE" | "TRANSFER";

export interface FinanceRecord {
  direction: FinanceDirection;
  requestId: number;
  taskId: number | null;
  paidBy: PaidBy;
  paymentMethod: PaymentMethod;
  grossAmount: number;
  netAmount: number;
  vatAmount: number;
  vatRecoverable: boolean;
  documentStatus: FinanceDocumentStatus;
  documentType: FinanceDocumentType;
  transactionDate: string;
  reimbursedAt: string | null;
  reimbursementMethod: ReimbursementMethod | null;
  archivedAt: string | null;
  isWage?: boolean;
}

export interface CashMovementRecord {
  movementType: CashMovementType;
  account: CashAccount;
  destinationAccount: CashDestinationAccount | null;
  grossAmount: number;
  netAmount: number;
  vatAmount: number;
  vatRate: VatRate;
  vatRecoverable: boolean;
  documentStatus: FinanceDocumentStatus;
  documentType: FinanceDocumentType;
  movementDate: string;
  archivedAt: string | null;
}

export interface VatSplit {
  grossAmount: number;
  netAmount: number;
  vatAmount: number;
}

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Splits an amount into gross/net/VAT. When `includesVat` is false the amount is the
 * net price and VAT is added on top; otherwise the amount already contains VAT.
 */
export function splitVat(amount: number, vatRate: VatRate, includesVat: boolean): VatSplit {
  if (includesVat) {
    const grossAmount = roundMoney(amount);
    const netAmount = roundMoney(grossAmount / (1 + vatRate / 100));
    return { grossAmount, netAmount, vatAmount: roundMoney(grossAmount - netAmount) };
  }

  const netAmount = roundMoney(amount);
  const vatAmount = roundMoney((netAmount * vatRate) / 100);
  return { grossAmount: roundMoney(netAmount + vatAmount), netAmount, vatAmount };
}

function sumBy(records: FinanceRecord[], pick: (record: FinanceRecord) => number): number {
  return roundMoney(records.reduce((total, record) => total + pick(record), 0));
}

/**
 * Cash: cash income minus company cash expenses minus worker reimbursements paid in cash.
 * Bank: transfer/card income minus company transfer/card expenses minus worker reimbursements paid by bank transfer.
 */
export function calculateBalances(allRecords: FinanceRecord[], allMovements: CashMovementRecord[] = []) {
  const records = allRecords.filter((r) => r.archivedAt === null);
  const isBankMethod = (record: FinanceRecord) => record.paymentMethod !== "CASH";
  const reimbursedWith = (method: ReimbursementMethod) =>
    records.filter((r) => r.direction === "EXPENSE" && r.paidBy === "WORKER" && r.reimbursedAt !== null && r.reimbursementMethod === method);

  const cashIncome = records.filter((r) => r.direction === "INCOME" && r.paymentMethod === "CASH");
  const companyCashExpense = records.filter((r) => r.direction === "EXPENSE" && r.paidBy === "COMPANY" && r.paymentMethod === "CASH");
  const bankIncome = records.filter((r) => r.direction === "INCOME" && isBankMethod(r));
  const companyBankExpense = records.filter((r) => r.direction === "EXPENSE" && r.paidBy === "COMPANY" && isBankMethod(r));

  const cash = roundMoney(
    sumBy(cashIncome, (r) => r.grossAmount) -
      sumBy(companyCashExpense, (r) => r.grossAmount) -
      sumBy(reimbursedWith("CASH"), (r) => r.grossAmount)
  );
  const bank = roundMoney(
    sumBy(bankIncome, (r) => r.grossAmount) -
      sumBy(companyBankExpense, (r) => r.grossAmount) -
      sumBy(reimbursedWith("BANK_TRANSFER"), (r) => r.grossAmount)
  );

  const balances: Record<CashDestinationAccount, number> = { CASH: cash, BANK: bank };
  for (const movement of allMovements.filter((item) => item.archivedAt === null)) {
    const account: CashDestinationAccount = movement.account === "HAND_CASH" ? "CASH" : movement.account;
    const signedAmount = movement.movementType === "OTHER_EXPENSE" ? -movement.grossAmount : movement.grossAmount;
    if (movement.movementType === "TRANSFER") {
      if (movement.account !== "HAND_CASH") {
        balances[account] = roundMoney(balances[account] - movement.grossAmount);
      }
      if (movement.destinationAccount) {
        balances[movement.destinationAccount] = roundMoney(balances[movement.destinationAccount] + movement.grossAmount);
      }
    } else {
      balances[account] = roundMoney(balances[account] + signedAmount);
    }
  }

  return {
    cash: balances.CASH,
    bank: balances.BANK,
    total: roundMoney(balances.CASH + balances.BANK),
    workerDebt: sumBy(
      records.filter((r) => r.direction === "EXPENSE" && r.paidBy === "WORKER" && r.reimbursedAt === null),
      (r) => r.grossAmount
    )
  };
}

export function calculateMonthlyVat(allRecords: FinanceRecord[], month: string, allMovements: CashMovementRecord[] = []) {
  const inMonth = allRecords.filter((r) => r.archivedAt === null && r.transactionDate.startsWith(month));
  const collected = sumBy(
    inMonth.filter((r) => r.direction === "INCOME" && r.documentStatus === "DOCUMENTED" && (r.documentType === "INVOICE" || r.documentType === "RECEIPT" || r.documentType === "BANK_RECEIPT")),
    (r) => r.vatAmount
  );
  const paid = sumBy(
    inMonth.filter((r) => r.direction === "EXPENSE" && r.vatRecoverable),
    (r) => r.vatAmount
  );
  const movementVat = allMovements.filter((movement) => movement.archivedAt === null && movement.movementDate.startsWith(month));
  const otherCollected = sumCashMovements(
    movementVat.filter((movement) => movement.movementType === "OTHER_INCOME" && movement.documentStatus === "DOCUMENTED" && ["INVOICE", "RECEIPT", "BANK_RECEIPT"].includes(movement.documentType)),
    (movement) => movement.vatAmount
  );
  const otherPaid = sumCashMovements(
    movementVat.filter((movement) => movement.movementType === "OTHER_EXPENSE" && movement.vatRecoverable),
    (movement) => movement.vatAmount
  );
  const collectedTotal = roundMoney(collected + otherCollected);
  const paidTotal = roundMoney(paid + otherPaid);

  return {
    month,
    collectedVat: collectedTotal,
    paidVat: paidTotal,
    netVatPayable: roundMoney(Math.max(0, collectedTotal - paidTotal)),
    carryForwardVat: roundMoney(Math.max(0, paidTotal - collectedTotal))
  };
}

export function calculateMonthlySummary(allRecords: FinanceRecord[], month: string, allMovements: CashMovementRecord[] = []) {
  const inMonth = allRecords.filter((r) => r.archivedAt === null && r.transactionDate.startsWith(month));
  const income = sumBy(
    inMonth.filter((r) => r.direction === "INCOME"),
    (r) => r.netAmount
  );
  const expense = sumBy(
    inMonth.filter((r) => r.direction === "EXPENSE"),
    (r) => (r.vatRecoverable ? r.netAmount : r.grossAmount)
  );
  const periodMovements = allMovements.filter((movement) => movement.archivedAt === null && movement.movementDate.startsWith(month));
  const otherIncome = sumCashMovements(periodMovements.filter((movement) => movement.movementType === "OTHER_INCOME"), (movement) => movement.grossAmount);
  const otherExpense = sumCashMovements(periodMovements.filter((movement) => movement.movementType === "OTHER_EXPENSE"), (movement) => movement.grossAmount);

  return { month, income, expense, net: roundMoney(income - expense), otherIncome, otherExpense, otherNet: roundMoney(otherIncome - otherExpense) };
}

function sumCashMovements(movements: CashMovementRecord[], pick: (movement: CashMovementRecord) => number): number {
  return roundMoney(movements.reduce((total, movement) => total + pick(movement), 0));
}

/** Profit is computed without VAT: net revenue minus net expenses. */
export function calculateProjectProfitability(allRecords: FinanceRecord[], requestId: number) {
  const own = allRecords.filter((r) => r.archivedAt === null && r.requestId === requestId);
  const revenue = sumBy(
    own.filter((r) => r.direction === "INCOME"),
    (r) => r.netAmount
  );
  const expenses = sumBy(
    own.filter((r) => r.direction === "EXPENSE"),
    (r) => (r.vatRecoverable ? r.netAmount : r.grossAmount)
  );

  return { revenue, expenses, profit: roundMoney(revenue - expenses) };
}

export function calculateTaskBudget(allRecords: FinanceRecord[], taskId: number, estimatedCost: number) {
  const spent = sumBy(
    allRecords.filter((r) => r.archivedAt === null && r.taskId === taskId && r.direction === "EXPENSE"),
    (r) => r.grossAmount
  );
  const overBudget = estimatedCost > 0 && spent > estimatedCost;

  return { spent, estimatedCost, remaining: roundMoney(estimatedCost - spent), status: overBudget ? "OVER_BUDGET" : "WITHIN_BUDGET" } as const;
}
