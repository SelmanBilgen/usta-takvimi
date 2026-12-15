"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Archive, ArrowLeft, BookOpen, CheckCircle2, Circle, Download, Pencil, Plus, RotateCcw } from "lucide-react";
import { FormEvent, useCallback, useEffect, useState } from "react";

import { DateField } from "../../../components/date-field";
import { api } from "../../../lib/api";
import { formatDate } from "../../../lib/date-format";

type PaidBy = "COMPANY" | "WORKER";
type PaymentMethod = "CASH" | "BANK_TRANSFER" | "CARD";
type DocumentStatus = "PENDING" | "DOCUMENTED" | "MISSING" | "UNKNOWN";
type DocumentType = "INVOICE" | "RECEIPT" | "BANK_RECEIPT" | "OTHER" | "NONE";
type CashAccount = "CASH" | "HAND_CASH" | "BANK";
type CashDestinationAccount = "CASH" | "BANK";
type CashMovementType = "OPENING_BALANCE" | "OTHER_INCOME" | "OTHER_EXPENSE" | "TRANSFER";
type PeriodMode = "month" | "last3" | "custom";

interface PeriodBalances { cash: number; bank: number; total: number; workerDebt: number }
interface PeriodVat { month: string; collectedVat: number; paidVat: number; netVatPayable: number; carryForwardVat: number }
interface PeriodMonth {
  month: string;
  openingBalances: PeriodBalances;
  closingBalances: PeriodBalances;
  projectIncome: number;
  projectExpense: number;
  otherIncome: number;
  otherExpense: number;
  transferTotal: number;
  openingBalanceAdded: number;
  monthlyVat: PeriodVat;
}

interface Summary {
  balances: PeriodBalances;
  monthlyVat: PeriodVat;
  monthlySummary: { month: string; income: number; expense: number; net: number; otherIncome: number; otherExpense: number; otherNet: number };
  period: { startMonth: string; endMonth: string; months: PeriodMonth[] };
}
interface Transaction {
  id: number;
  direction: "INCOME" | "EXPENSE";
  requestId: number;
  taskId: number | null;
  workerId: number | null;
  paidBy: PaidBy;
  paymentMethod: PaymentMethod;
  vatRate: number;
  documentStatus: DocumentStatus;
  documentType: DocumentType;
  vatRecoverable: boolean;
  grossAmount: number;
  vatAmount: number;
  netAmount: number;
  description: string | null;
  source: "ADMIN" | "WORKER" | "CUSTOMER";
  needsReview: boolean;
  transactionDate: string;
  reimbursedAt: string | null;
  reimbursementMethod: "CASH" | "BANK_TRANSFER" | null;
  receiptUrl: string | null;
  archivedAt: string | null;
}
interface TaskRow {
  id: number;
  requestId: number;
  title: string;
  workerId: number | null;
  estimatedCost: number;
  materialBudget: number;
  budgetTotal: number;
  wagePaid: number;
  wageRemaining: number;
  status: "OPEN" | "COMPLETED";
  archivedAt: string | null;
  spent: number;
  budgetStatus: "WITHIN_BUDGET" | "OVER_BUDGET";
}
interface ProjectRow {
  requestId: number;
  clientName: string;
  startDate: string;
  expertiseName: string;
  status: string;
  estimatedCost: number;
  contractTotal: number;
  archivedAt: string | null;
  tasks: TaskRow[];
  profitability: { revenue: number; expenses: number; profit: number };
}
interface Worker { id: number; name: string }
interface CashMovement {
  id: number;
  movementType: CashMovementType;
  account: CashAccount;
  destinationAccount: CashDestinationAccount | null;
  grossAmount: number;
  vatRate: number;
  vatAmount: number;
  vatRecoverable: boolean;
  documentStatus: DocumentStatus;
  documentType: DocumentType;
  description: string;
  receiptUrl: string | null;
  movementDate: string;
  archivedAt: string | null;
}

interface TransactionForm {
  direction: "INCOME" | "EXPENSE";
  requestId: string;
  taskId: string;
  workerId: string;
  paidBy: PaidBy;
  paymentMethod: PaymentMethod;
  vatRate: string;
  amount: string;
  amountIncludesVat: boolean;
  description: string;
  transactionDate: string;
  documentStatus: DocumentStatus;
  documentType: DocumentType;
  vatRecoverable: boolean;
}

const vatRates = ["0", "1", "10", "20"];
const money = new Intl.NumberFormat("tr-TR", { style: "currency", currency: "EUR" });
const apiBaseUrl = (process.env.NEXT_PUBLIC_API_URL?.trim() || "http://localhost:4000").replace(/\/+$/, "");

function receiptHref(url: string): string {
  return url.startsWith("/") ? `${apiBaseUrl}${url}` : url;
}

function toFormData(fields: Record<string, string | number | boolean | File | undefined>): FormData {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) {
    if (value === undefined) continue;
    data.append(key, value instanceof File ? value : String(value));
  }
  return data;
}
const paymentLabels: Record<PaymentMethod, string> = { CASH: "Nakit", BANK_TRANSFER: "Banka", CARD: "Kart" };
const documentStatusLabels: Record<DocumentStatus, string> = { PENDING: "Belge bekleniyor", DOCUMENTED: "Belgeli", MISSING: "Belge yok", UNKNOWN: "Bilinmiyor" };
const documentTypeLabels: Record<DocumentType, string> = { INVOICE: "Fatura", RECEIPT: "Fiş", BANK_RECEIPT: "Banka dekontu", OTHER: "Diğer belge", NONE: "Belge yok" };
const cashAccountLabels: Record<CashAccount, string> = { CASH: "Nakit kasa", HAND_CASH: "Elden Nakit", BANK: "Banka" };
const cashMovementLabels: Record<CashMovementType, string> = { OPENING_BALANCE: "Açılış bakiyesi", OTHER_INCOME: "Diğer gelir", OTHER_EXPENSE: "Diğer gider", TRANSFER: "Hesap aktarımı" };

function round(value: number) {
  return Math.round(value * 100) / 100;
}

function currentMonth() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
}

function shiftMonth(value: string, offset: number) {
  const [year, month] = value.split("-").map(Number);
  const shifted = new Date(year, month - 1 + offset, 1);
  return `${shifted.getFullYear()}-${String(shifted.getMonth() + 1).padStart(2, "0")}`;
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

// Mirrors the server split in finance.calculations.ts so the preview matches the saved values.
function vatPreview(amount: number, rate: number, includesVat: boolean) {
  const factor = rate / 100;
  if (includesVat) {
    const gross = round(amount);
    const net = round(gross / (1 + factor));
    return { net, vat: round(gross - net), gross };
  }
  const net = round(amount);
  const vat = round(net * factor);
  return { net, vat, gross: round(net + vat) };
}

function emptyForm(): TransactionForm {
  return {
    direction: "EXPENSE",
    requestId: "",
    taskId: "",
    workerId: "",
    paidBy: "COMPANY",
    paymentMethod: "BANK_TRANSFER",
    vatRate: "20",
    amount: "",
    amountIncludesVat: true,
    documentStatus: "MISSING",
    documentType: "RECEIPT",
    vatRecoverable: false,
    description: "",
    transactionDate: today()
  };
}

function Badge({ tone, children }: { tone: "green" | "red" | "gray"; children: string }) {
  const classes = {
    green: "bg-emerald-100 text-emerald-800",
    red: "bg-rose-100 text-rose-800",
    gray: "bg-slate-100 text-slate-700"
  }[tone];
  return <span className={`inline-block px-2 py-0.5 text-xs font-bold ${classes}`}>{children}</span>;
}

export default function AdminFinancePage() {
  const router = useRouter();
  const [month, setMonth] = useState(currentMonth());
  const [periodMode, setPeriodMode] = useState<PeriodMode>("month");
  const [customStartMonth, setCustomStartMonth] = useState(currentMonth());
  const [customEndMonth, setCustomEndMonth] = useState(currentMonth());
  const [showArchived, setShowArchived] = useState(false);
  const [activeView, setActiveView] = useState<"overview" | "income" | "expenses" | "projects" | "documents" | "accounting" | "cash-movements">("overview");
  const [summary, setSummary] = useState<Summary | null>(null);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [cashMovements, setCashMovements] = useState<CashMovement[]>([]);
  const [projects, setProjects] = useState<ProjectRow[]>([]);
  const [clientFilter, setClientFilter] = useState("");
  const [workers, setWorkers] = useState<Worker[]>([]);
  const [form, setForm] = useState<TransactionForm>(emptyForm);
  const [cashMovementForm, setCashMovementForm] = useState({ movementType: "OTHER_EXPENSE" as CashMovementType, account: "BANK" as CashAccount, destinationAccount: "CASH" as CashDestinationAccount, amount: "", amountIncludesVat: true, vatRate: "0", vatRecoverable: false, documentStatus: "MISSING" as DocumentStatus, documentType: "RECEIPT" as DocumentType, description: "", movementDate: today() });
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [cashReceiptFile, setCashReceiptFile] = useState<File | null>(null);
  const [receiptInputKey, setReceiptInputKey] = useState(0);
  const [editing, setEditing] = useState<Transaction | null>(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const startMonth = periodMode === "custom" ? customStartMonth : periodMode === "last3" ? shiftMonth(month, -2) : month;
  const endMonth = periodMode === "custom" ? customEndMonth : month;

  useEffect(() => {
    if (!localStorage.getItem("ustatakvimi_admin_token")) router.replace("/login");
  }, [router]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const suffix = showArchived ? "?includeArchived=true" : "";
    try {
      const [summaryResponse, transactionResponse, projectResponse, workerResponse, movementsResponse] = await Promise.all([
        api.get<Summary>(`/admin/finance/summary?startMonth=${startMonth}&endMonth=${endMonth}`),
        api.get<{ transactions: Transaction[] }>(`/admin/finance/transactions${suffix}`),
        api.get<{ projects: ProjectRow[] }>(`/admin/finance/projects${suffix}`),
        api.get<{ workers: Worker[] }>("/admin/manage/workers"),
        api.get<{ movements: CashMovement[] }>(`/admin/finance/cash-movements${suffix}`)
      ]);
      setSummary(summaryResponse);
      setTransactions(transactionResponse.transactions ?? []);
      setProjects(projectResponse.projects ?? []);
      setWorkers(workerResponse.workers ?? []);
      setCashMovements(movementsResponse.movements ?? []);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Finans verileri yüklenemedi.");
    } finally {
      setLoading(false);
    }
  }, [startMonth, endMonth, showArchived]);

  useEffect(() => { void load(); }, [load]);


  async function run(action: () => Promise<unknown>, successMessage: string): Promise<boolean> {
    setError(null);
    setMessage(null);
    try {
      await action();
      setMessage(successMessage);
      await load();
      return true;
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : "İşlem başarısız oldu.");
      return false;
    }
  }

  function startEdit(item: Transaction) {
    setError(null);
    setMessage(null);
    setEditing(item);
    setForm({
      direction: item.direction,
      requestId: String(item.requestId),
      taskId: item.taskId ? String(item.taskId) : "",
      workerId: item.workerId ? String(item.workerId) : "",
      paidBy: item.paidBy,
      paymentMethod: item.paymentMethod,
      vatRate: String(item.vatRate),
      documentStatus: item.documentStatus,
      documentType: item.documentType,
      vatRecoverable: item.vatRecoverable,
      amount: String(item.grossAmount),
      amountIncludesVat: true,
      description: item.description ?? "",
      transactionDate: item.transactionDate
    });
    setActiveView(item.direction === "INCOME" ? "income" : "expenses");
  }

  function cancelEdit() {
    setEditing(null);
    setReceiptFile(null);
    setReceiptInputKey((key) => key + 1);
    setForm(emptyForm());
  }

  async function saveTransaction(event: FormEvent) {
    event.preventDefault();
    if (editing) {
      const body: Record<string, unknown> = {
        direction: form.direction,
        taskId: form.direction === "EXPENSE" && form.taskId ? Number(form.taskId) : null,
        paymentMethod: form.paymentMethod,
        vatRate: Number(form.vatRate),
        documentStatus: form.documentStatus,
        documentType: form.documentType,
        vatRecoverable: form.vatRecoverable,
        description: form.description || null,
        transactionDate: form.transactionDate
      };
      // The server rejects amount and paidBy changes once a worker expense is reimbursed.
      if (!editing.reimbursedAt) {
        body.paidBy = form.paidBy;
        body.amount = Number(form.amount);
        body.amountIncludesVat = form.amountIncludesVat;
      }
      const multipart = receiptFile ? new FormData() : null;
      if (multipart) {
        for (const [key, value] of Object.entries(body)) {
          if (value === null && (key === "taskId" || key === "description")) multipart.append(key, "");
          else if (value !== null && value !== undefined) multipart.append(key, String(value));
        }
        if (receiptFile) multipart.append("receipt", receiptFile);
      }
      const saved = await run(
        () => multipart ? api.patchForm(`/admin/finance/transactions/${editing.id}`, multipart) : api.patch(`/admin/finance/transactions/${editing.id}`, body),
        "Kayıt güncellendi."
      );
      if (!saved) return;
      cancelEdit();
      return;
    }
    if (!form.requestId) {
      setError("Lütfen bir proje seçin.");
      return;
    }
    const body = {
      direction: form.direction,
      requestId: Number(form.requestId),
      taskId: form.direction === "EXPENSE" && form.taskId ? Number(form.taskId) : undefined,
      workerId: form.paidBy === "WORKER" && form.workerId ? Number(form.workerId) : undefined,
      paidBy: form.paidBy,
      paymentMethod: form.paymentMethod,
      vatRate: Number(form.vatRate),
      documentStatus: form.documentStatus,
      documentType: form.documentType,
      vatRecoverable: form.vatRecoverable,
      amount: Number(form.amount),
      amountIncludesVat: form.amountIncludesVat,
      description: form.description || undefined,
      transactionDate: form.transactionDate
    };
    // A receipt needs multipart; without one the JSON body is sent as before.
    const multipart = receiptFile ? toFormData({ ...body, receipt: receiptFile }) : null;
    const saved = await run(
      () => (multipart ? api.postForm("/admin/finance/transactions", multipart) : api.post("/admin/finance/transactions", body)),
      "Kayıt eklendi."
    );
    if (!saved) return;
    setReceiptFile(null);
    setReceiptInputKey((key) => key + 1);
    setForm((current) => ({ ...emptyForm(), direction: current.direction, transactionDate: current.transactionDate }));
  }

  function changeCashMovementType(movementType: CashMovementType) {
    setCashMovementForm((current) => ({
      ...current,
      movementType,
      account: movementType !== "TRANSFER" && current.account === "HAND_CASH" ? "CASH" : current.account,
      vatRate: "0",
      vatRecoverable: false,
      documentStatus: movementType === "OTHER_INCOME" ? "PENDING" : movementType === "OTHER_EXPENSE" ? "MISSING" : "UNKNOWN",
      documentType: movementType === "OTHER_INCOME" ? "INVOICE" : movementType === "OTHER_EXPENSE" ? "RECEIPT" : "NONE"
    }));
  }

  async function saveCashMovement(event: FormEvent) {
    event.preventDefault();
    if (cashMovementForm.movementType === "TRANSFER" && cashMovementForm.account === cashMovementForm.destinationAccount) {
      setError("Aktarım için kaynak ve hedef hesap farklı olmalıdır.");
      return;
    }
    const body = {
      movementType: cashMovementForm.movementType,
      account: cashMovementForm.account,
      destinationAccount: cashMovementForm.movementType === "TRANSFER" ? cashMovementForm.destinationAccount : undefined,
      amount: Number(cashMovementForm.amount),
      amountIncludesVat: cashMovementForm.amountIncludesVat,
      vatRate: Number(cashMovementForm.vatRate),
      vatRecoverable: cashMovementForm.vatRecoverable,
      documentStatus: cashMovementForm.documentStatus,
      documentType: cashMovementForm.documentType,
      description: cashMovementForm.description,
      movementDate: cashMovementForm.movementDate
    };
    const multipart = cashReceiptFile ? toFormData({ ...body, receipt: cashReceiptFile }) : null;
    const saved = await run(
      () => multipart ? api.postForm("/admin/finance/cash-movements", multipart) : api.post("/admin/finance/cash-movements", body),
      "Kasa/banka hareketi kaydedildi."
    );
    if (!saved) return;
    setCashReceiptFile(null);
    setCashMovementForm((current) => ({ ...current, amount: "", description: "", movementDate: today() }));
  }


  async function downloadReport(path: string, filename: string) {
    setError(null);
    try {
      await api.download(path, filename);
    } catch (downloadError) {
      setError(downloadError instanceof Error ? downloadError.message : "Rapor indirilemedi.");
    }
  }

  const preview = vatPreview(Number(form.amount) || 0, Number(form.vatRate), form.amountIncludesVat);
  const selectedProject = projects.find((project) => String(project.requestId) === form.requestId);
  const workerName = (id: number | null) => workers.find((worker) => worker.id === id)?.name ?? (id ? `Usta #${id}` : "-");
  const clientNames = Array.from(new Set(projects.map((project) => project.clientName))).sort((a, b) => a.localeCompare(b, "tr"));
  const visibleProjects = projects
    .filter((project) => !clientFilter || project.clientName === clientFilter)
    .sort((a, b) => b.startDate.localeCompare(a.startDate) || b.requestId - a.requestId);
  const transactionsForPeriod = transactions.filter((item) => item.transactionDate.slice(0, 7) >= startMonth && item.transactionDate.slice(0, 7) <= endMonth);
  const visibleCashMovements = cashMovements.filter((movement) => movement.movementDate.slice(0, 7) >= startMonth && movement.movementDate.slice(0, 7) <= endMonth);
  const accountingTransactions = transactionsForPeriod.filter((item) => item.documentStatus === "DOCUMENTED" && item.documentType !== "NONE" && !item.needsReview && !item.archivedAt);
  const accountingIncome = accountingTransactions.filter((item) => item.direction === "INCOME").reduce((total, item) => total + item.netAmount, 0);
  const accountingExpense = accountingTransactions.filter((item) => item.direction === "EXPENSE").reduce((total, item) => total + (item.vatRecoverable ? item.netAmount : item.grossAmount), 0);
  const periodStartBalances = summary?.period.months[0]?.openingBalances ?? summary?.balances;
  const periodEndBalances = summary?.period.months.at(-1)?.closingBalances ?? summary?.balances;
  const balanceChangeLabel = (opening: number | undefined, closing: number | undefined) => {
    const change = round((closing ?? 0) - (opening ?? 0));
    if (change > 0) return { text: `+${money.format(change)} artış`, className: "text-emerald-700" };
    if (change < 0) return { text: `${money.format(change)} azalış`, className: "text-rose-700" };
    return { text: `${money.format(0)} değişmedi`, className: "text-slate-500" };
  };
  const cashBalanceChange = balanceChangeLabel(periodStartBalances?.cash, periodEndBalances?.cash);
  const bankBalanceChange = balanceChangeLabel(periodStartBalances?.bank, periodEndBalances?.bank);
  const periodTotals = summary?.period.months.reduce((totals, item) => ({
    projectIncome: totals.projectIncome + item.projectIncome,
    projectExpense: totals.projectExpense + item.projectExpense,
    otherIncome: totals.otherIncome + item.otherIncome,
    otherExpense: totals.otherExpense + item.otherExpense,
    transfers: totals.transfers + item.transferTotal,
    openingBalanceAdded: totals.openingBalanceAdded + item.openingBalanceAdded
  }), { projectIncome: 0, projectExpense: 0, otherIncome: 0, otherExpense: 0, transfers: 0, openingBalanceAdded: 0 });

  return (
    <main className="min-h-screen bg-[#f4f6f1] text-[#172c28]">
      <header className="border-b border-[#dce4dc] bg-white">
        <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-4 md:px-8">
          <Link href="/admin" aria-label="Geri" className="grid h-9 w-9 place-items-center border border-slate-200 text-slate-700 hover:bg-slate-50"><ArrowLeft size={17} /></Link>
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-[#b35e32]">Muhasebe</p>
            <h1 className="text-xl font-black">Maliyet &amp; finans</h1>
          </div>
          <Link href="/request" aria-label="Yeni talep oluştur" title="Yeni talep oluştur" className="ml-auto inline-flex h-9 w-9 shrink-0 items-center justify-center border border-[#dce4dc] text-[#245c51] hover:bg-[#f4f6f1]"><Plus size={16} /></Link>
          <Link href="/admin/finance/guide" className="inline-flex shrink-0 items-center gap-2 border border-[#dce4dc] px-2 py-2 text-xs font-bold text-[#245c51] hover:bg-[#f4f6f1] sm:px-3 sm:text-sm"><BookOpen size={16} /><span>Kullanım rehberi</span></Link>
        </div>
      </header>

      <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 md:px-8">
        {error && <p role="alert" className="border-l-2 border-rose-600 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}
        {message && <p role="status" className="border-l-2 border-emerald-700 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">{message}</p>}

        <nav aria-label="Finans görünümleri" className="flex flex-wrap gap-1 border-b border-[#dce4dc]">
          {([
            ["overview", "Özet"],
            ["income", "Gelir / faturalar"],
            ["expenses", "Giderler"],
            ["projects", "Projeler"],
            ["documents", "Belge kontrolü"],
            ["accounting", "Muhasebe defteri"],
            ["cash-movements", "Kasa / banka hareketleri"]
          ] as const).map(([view, label]) => (
            <button key={view} type="button" aria-pressed={activeView === view} onClick={() => { setEditing(null); setActiveView(view); }} className={`border-b-2 px-3 py-2 text-sm font-bold ${activeView === view ? "border-[#245c51] text-[#245c51]" : "border-transparent text-slate-600 hover:text-[#245c51]"}`}>
              {label}
            </button>
          ))}
        </nav>

        <section className="flex flex-wrap items-end justify-between gap-3 bg-white p-4">
          <label className="text-xs font-bold text-slate-600">Dönem
            <select value={periodMode} onChange={(event) => setPeriodMode(event.target.value as PeriodMode)} className="form-control mt-1">
              <option value="month">Tek ay</option>
              <option value="last3">Son 3 ay</option>
              <option value="custom">Özel aralık</option>
            </select>
          </label>
          {periodMode === "month" && <label className="text-xs font-bold text-slate-600">Ay<input type="month" value={month} onChange={(event) => setMonth(event.target.value)} className="form-control mt-1" /></label>}
          {periodMode === "last3" && <label className="text-xs font-bold text-slate-600">Bitiş ayı<input type="month" value={month} onChange={(event) => setMonth(event.target.value)} className="form-control mt-1" /></label>}
          {periodMode === "custom" && <>
            <label className="text-xs font-bold text-slate-600">Başlangıç<input type="month" value={customStartMonth} onChange={(event) => setCustomStartMonth(event.target.value)} className="form-control mt-1" /></label>
            <label className="text-xs font-bold text-slate-600">Bitiş<input type="month" value={customEndMonth} onChange={(event) => setCustomEndMonth(event.target.value)} className="form-control mt-1" /></label>
          </>}
          <label className="inline-flex items-center gap-2 text-sm font-semibold">
            <input type="checkbox" checked={showArchived} onChange={(event) => setShowArchived(event.target.checked)} />
            Arşivlenmişleri göster
          </label>
          <div className="flex flex-wrap gap-2">
            <button onClick={() => downloadReport(`/admin/finance/reports/monthly.pdf?month=${endMonth}`, `gelir-gider-${endMonth}.pdf`)} className="inline-flex items-center gap-2 border border-[#dce4dc] bg-white px-3 py-2 text-sm font-bold text-[#245c51]"><Download size={15} /> PDF ({endMonth})</button>
            <button onClick={() => downloadReport(`/admin/finance/reports/monthly.xlsx?month=${endMonth}`, `gelir-gider-${endMonth}.xlsx`)} className="inline-flex items-center gap-2 border border-[#dce4dc] bg-white px-3 py-2 text-sm font-bold text-[#245c51]"><Download size={15} /> Excel ({endMonth})</button>
          </div>
        </section>

        {loading || !summary ? <p className="text-sm text-slate-600">Finans verileri yükleniyor...</p> : <>
          {activeView === "overview" && <>
          <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-5">
            <div className="bg-white p-4"><p className="text-xs font-bold text-slate-500">Dönem başı nakit</p><p className="mt-1 text-xl font-black">{money.format(periodStartBalances?.cash ?? 0)}</p></div>
            <div className="bg-white p-4"><p className="text-xs font-bold text-slate-500">Dönem sonu nakit</p><p className="mt-1 text-xl font-black">{money.format(periodEndBalances?.cash ?? 0)}</p><p aria-label={`Dönem başına göre nakit değişimi: ${cashBalanceChange.text}`} className={`mt-1 text-xs font-bold ${cashBalanceChange.className}`}>{cashBalanceChange.text}</p></div>
            <div className="bg-white p-4"><p className="text-xs font-bold text-slate-500">Dönem başı banka</p><p className="mt-1 text-xl font-black">{money.format(periodStartBalances?.bank ?? 0)}</p></div>
            <div className="bg-white p-4"><p className="text-xs font-bold text-slate-500">Dönem sonu banka</p><p className="mt-1 text-xl font-black">{money.format(periodEndBalances?.bank ?? 0)}</p><p aria-label={`Dönem başına göre banka değişimi: ${bankBalanceChange.text}`} className={`mt-1 text-xs font-bold ${bankBalanceChange.className}`}>{bankBalanceChange.text}</p></div>
            <div className="bg-white p-4"><p className="text-xs font-bold text-slate-500">Açık usta borcu</p><p className="mt-1 text-xl font-black text-rose-700">{money.format(summary.balances.workerDebt)}</p></div>
          </section>

          <section className="space-y-3 bg-white p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-base font-black">Dönem hareketleri</h2>
              <p className="text-xs text-slate-500">Proje kayıtları ve projesiz kasa/banka hareketleri ayrı gösterilir.</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-left text-sm">
                <thead className="bg-[#f4f6f1] text-xs uppercase text-slate-600"><tr><th className="px-3 py-2">Ay</th><th className="px-3 py-2 text-right">Açılış eklenen</th><th className="px-3 py-2 text-right">Proje girişi</th><th className="px-3 py-2 text-right">Proje çıkışı</th><th className="px-3 py-2 text-right">Diğer gelir</th><th className="px-3 py-2 text-right">Diğer gider</th><th className="px-3 py-2 text-right">Aktarım</th><th className="px-3 py-2 text-right">Nakit kapanış</th><th className="px-3 py-2 text-right">Banka kapanış</th></tr></thead>
                <tbody>
                  {summary.period.months.map((item) => <tr key={item.month} className="border-t border-[#eef2ee]">
                    <td className="px-3 py-2 font-semibold">{item.month}</td>
                    <td className="px-3 py-2 text-right">{money.format(item.openingBalanceAdded)}</td>
                    <td className="px-3 py-2 text-right">{money.format(item.projectIncome)}</td>
                    <td className="px-3 py-2 text-right">{money.format(item.projectExpense)}</td>
                    <td className="px-3 py-2 text-right">{money.format(item.otherIncome)}</td>
                    <td className="px-3 py-2 text-right">{money.format(item.otherExpense)}</td>
                    <td className="px-3 py-2 text-right">{money.format(item.transferTotal)}</td>
                    <td className="px-3 py-2 text-right font-semibold">{money.format(item.closingBalances.cash)}</td>
                    <td className="px-3 py-2 text-right font-semibold">{money.format(item.closingBalances.bank)}</td>
                  </tr>)}
                  {periodTotals && <tr className="border-t-2 border-[#dce4dc] font-black"><td className="px-3 py-2">Dönem toplamı</td><td className="px-3 py-2 text-right">{money.format(periodTotals.openingBalanceAdded)}</td><td className="px-3 py-2 text-right">{money.format(periodTotals.projectIncome)}</td><td className="px-3 py-2 text-right">{money.format(periodTotals.projectExpense)}</td><td className="px-3 py-2 text-right">{money.format(periodTotals.otherIncome)}</td><td className="px-3 py-2 text-right">{money.format(periodTotals.otherExpense)}</td><td className="px-3 py-2 text-right">{money.format(periodTotals.transfers)}</td><td className="px-3 py-2 text-right">{money.format(periodEndBalances?.cash ?? 0)}</td><td className="px-3 py-2 text-right">{money.format(periodEndBalances?.bank ?? 0)}</td></tr>}
                </tbody>
              </table>
            </div>
          </section>

          <section className="space-y-3 bg-white p-4">
            <div><h2 className="text-base font-black">Aylık KDV</h2><p className="mt-1 text-xs text-slate-500">Her ay ayrı hesaplanır; dönem toplamına birleştirilmez.</p></div>
            <div className="overflow-x-auto"><table className="w-full min-w-[700px] text-left text-sm">
              <thead className="bg-[#f4f6f1] text-xs uppercase text-slate-600"><tr><th className="px-3 py-2">Ay</th><th className="px-3 py-2 text-right">Gelir KDV&apos;si</th><th className="px-3 py-2 text-right">İndirilebilir gider KDV&apos;si</th><th className="px-3 py-2 text-right">Net KDV</th><th className="px-3 py-2 text-right">Aylık fark</th></tr></thead>
              <tbody>{summary.period.months.map((item) => <tr key={item.month} className="border-t border-[#eef2ee]"><td className="px-3 py-2 font-semibold">{item.month}</td><td className="px-3 py-2 text-right">{money.format(item.monthlyVat.collectedVat)}</td><td className="px-3 py-2 text-right">{money.format(item.monthlyVat.paidVat)}</td><td className="px-3 py-2 text-right font-bold">{money.format(item.monthlyVat.netVatPayable)}</td><td className="px-3 py-2 text-right">{money.format(item.monthlyVat.carryForwardVat)}</td></tr>)}</tbody>
            </table></div>
          </section>
          </>}

          {activeView === "cash-movements" && <section className="grid gap-6 xl:grid-cols-[minmax(300px,.8fr)_minmax(0,1.4fr)]">
            <form onSubmit={saveCashMovement} className="space-y-3 bg-white p-4">
              <h2 className="text-base font-black">Kasa / banka hareketi ekle</h2>
              <label className="block text-xs font-bold text-slate-600">Hareket türü
                <select value={cashMovementForm.movementType} onChange={(event) => changeCashMovementType(event.target.value as CashMovementType)} className="form-control mt-1">
                  <option value="OPENING_BALANCE">Açılış bakiyesi</option>
                  <option value="OTHER_INCOME">Diğer gelir</option>
                  <option value="OTHER_EXPENSE">Diğer gider</option>
                  <option value="TRANSFER">Nakit / banka aktarımı</option>
                </select>
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-xs font-bold text-slate-600">{cashMovementForm.movementType === "TRANSFER" ? "Kaynak hesap" : "Hesap"}
                  <select value={cashMovementForm.account} onChange={(event) => setCashMovementForm({ ...cashMovementForm, account: event.target.value as CashAccount })} className="form-control mt-1">
                    <option value="CASH">Nakit kasa</option>{cashMovementForm.movementType === "TRANSFER" && <option value="HAND_CASH">Elden Nakit</option>}<option value="BANK">Banka</option>
                  </select>
                </label>
                {cashMovementForm.movementType === "TRANSFER" && <label className="text-xs font-bold text-slate-600">Hedef hesap
                  <select value={cashMovementForm.destinationAccount} onChange={(event) => setCashMovementForm({ ...cashMovementForm, destinationAccount: event.target.value as CashDestinationAccount })} className="form-control mt-1">
                    <option value="CASH">Nakit kasa</option><option value="BANK">Banka</option>
                  </select>
                </label>}
                <label className="text-xs font-bold text-slate-600">Tutar (€)
                  <input required type="number" min="0.01" step="0.01" value={cashMovementForm.amount} onChange={(event) => setCashMovementForm({ ...cashMovementForm, amount: event.target.value })} className="form-control mt-1" />
                </label>
                <DateField label="Tarih" value={cashMovementForm.movementDate} onChange={(movementDate) => setCashMovementForm({ ...cashMovementForm, movementDate })} />
                {(["OTHER_INCOME", "OTHER_EXPENSE"] as CashMovementType[]).includes(cashMovementForm.movementType) && <>
                  <label className="text-xs font-bold text-slate-600">KDV oranı (%)
                    <select value={cashMovementForm.vatRate} onChange={(event) => setCashMovementForm({ ...cashMovementForm, vatRate: event.target.value })} className="form-control mt-1">
                      {vatRates.map((rate) => <option key={rate} value={rate}>%{rate}</option>)}
                    </select>
                  </label>
                  <label className="text-xs font-bold text-slate-600">Belge durumu
                    <select value={cashMovementForm.documentStatus} onChange={(event) => setCashMovementForm({ ...cashMovementForm, documentStatus: event.target.value as DocumentStatus, vatRecoverable: event.target.value === "DOCUMENTED" ? cashMovementForm.vatRecoverable : false })} className="form-control mt-1">
                      <option value="PENDING">Belge bekleniyor</option><option value="DOCUMENTED">Belgeli</option><option value="MISSING">Belge yok</option><option value="UNKNOWN">Bilinmiyor</option>
                    </select>
                  </label>
                  <label className="text-xs font-bold text-slate-600">Belge türü
                    <select value={cashMovementForm.documentType} onChange={(event) => setCashMovementForm({ ...cashMovementForm, documentType: event.target.value as DocumentType })} className="form-control mt-1">
                      <option value="INVOICE">Fatura</option><option value="RECEIPT">Fiş</option><option value="BANK_RECEIPT">Banka dekontu</option><option value="OTHER">Diğer belge</option><option value="NONE">Belge yok</option>
                    </select>
                  </label>
                  {cashMovementForm.movementType === "OTHER_EXPENSE" && Number(cashMovementForm.vatRate) > 0 && cashMovementForm.documentStatus === "DOCUMENTED" && <label className="inline-flex items-center gap-2 text-sm font-semibold sm:col-span-2">
                    <input type="checkbox" checked={cashMovementForm.vatRecoverable} onChange={(event) => setCashMovementForm({ ...cashMovementForm, vatRecoverable: event.target.checked })} />
                    Gider KDV&apos;si indirilebilir
                  </label>}
                </>}
              </div>
              <label className="inline-flex items-center gap-2 text-sm font-semibold">
                <input type="checkbox" checked={cashMovementForm.amountIncludesVat} onChange={(event) => setCashMovementForm({ ...cashMovementForm, amountIncludesVat: event.target.checked })} disabled={!["OTHER_INCOME", "OTHER_EXPENSE"].includes(cashMovementForm.movementType)} />
                Tutar KDV dahil
              </label>
              <label className="block text-xs font-bold text-slate-600">Açıklama
                <input required maxLength={500} value={cashMovementForm.description} onChange={(event) => setCashMovementForm({ ...cashMovementForm, description: event.target.value })} placeholder={cashMovementForm.movementType === "OPENING_BALANCE" ? "Örn. 2026 dönem başı kasa" : cashMovementForm.movementType === "TRANSFER" ? "Örn. ATM'den kasaya çekim" : "Örn. banka masrafı, ofis kirası"} className="form-control mt-1" />
              </label>
              <label className="block text-xs font-bold text-slate-600">Belge / dekont fotoğrafı (isteğe bağlı)
                <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setCashReceiptFile(event.target.files?.[0] ?? null)} className="form-control mt-1" />
              </label>
              <button type="submit" className="bg-[#173f37] px-4 py-2 text-sm font-bold text-white">Hareketi kaydet</button>
            </form>

            <section className="space-y-3 bg-white p-4">
              <div><h2 className="text-base font-black">Dönem hareketleri</h2><p className="mt-1 text-xs text-slate-500">Aktarımlar kasalar arasında görünür; gelir veya gider toplamına katılmaz.</p></div>
              <div className="overflow-x-auto"><table className="w-full min-w-[700px] text-left text-sm">
                <thead className="bg-[#f4f6f1] text-xs uppercase text-slate-600"><tr><th className="px-3 py-2">Tarih</th><th className="px-3 py-2">Hareket</th><th className="px-3 py-2">Hesap</th><th className="px-3 py-2">Açıklama</th><th className="px-3 py-2 text-right">Tutar</th><th className="px-3 py-2" /></tr></thead>
                <tbody>
                  {visibleCashMovements.map((movement) => <tr key={movement.id} className={`border-t border-[#eef2ee] ${movement.archivedAt ? "opacity-50" : ""}`}>
                    <td className="px-3 py-2">{formatDate(movement.movementDate)}</td>
                    <td className="px-3 py-2">{cashMovementLabels[movement.movementType]}</td>
                    <td className="px-3 py-2">{cashAccountLabels[movement.account]}{movement.destinationAccount ? ` → ${cashAccountLabels[movement.destinationAccount]}` : ""}</td>
                    <td className="px-3 py-2">{movement.description}{movement.archivedAt && <Badge tone="gray">Arşivlendi</Badge>}</td>
                    <td className="px-3 py-2 text-right font-bold">{money.format(movement.grossAmount)}</td>
                    <td className="px-3 py-2 text-right">{movement.archivedAt ? <button type="button" onClick={() => run(() => api.patch(`/admin/finance/cash-movements/${movement.id}`, { archived: false }), "Hareket arşivden çıkarıldı.")} className="text-xs font-bold text-[#245c51]"><RotateCcw size={14} /> Geri al</button> : <button type="button" onClick={() => run(() => api.patch(`/admin/finance/cash-movements/${movement.id}`, { archived: true }), "Hareket arşivlendi.")} className="text-xs font-bold text-slate-600"><Archive size={14} /> Arşivle</button>}</td>
                  </tr>)}
                  {visibleCashMovements.length === 0 && <tr><td colSpan={6} className="px-3 py-6 text-center text-slate-500">Bu dönemde projesiz kasa/banka hareketi yok.</td></tr>}
                </tbody>
              </table></div>
            </section>
          </section>}

          {(activeView === "income" || activeView === "expenses") && <section className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
            <form onSubmit={saveTransaction} className="space-y-3 bg-white p-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-black">{editing ? `Kaydı düzenle #${editing.id}` : "Gelir / gider kaydı"}</h2>
                {editing && <button type="button" onClick={cancelEdit} className="text-xs font-bold text-slate-600 underline">Vazgeç</button>}
              </div>
              {editing && <p className="text-xs text-slate-500">Proje ve usta bilgisi düzenlemede değiştirilemez. Geri ödemesi yapılmış kaydın tutarı ve ödeyeni de değiştirilemez.</p>}
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-xs font-bold text-slate-600">Tür
                  <select value={form.direction} onChange={(event) => {
                    const direction = event.target.value as "INCOME" | "EXPENSE";
                    setForm({ ...form, direction, paidBy: "COMPANY", taskId: "", documentStatus: direction === "INCOME" ? "PENDING" : "MISSING", documentType: direction === "INCOME" ? "INVOICE" : "RECEIPT", vatRecoverable: false });
                  }} disabled={Boolean(editing)} className="form-control mt-1">
                    <option value="EXPENSE">Gider</option>
                    <option value="INCOME">Gelir</option>
                  </select>
                </label>
                <label className="text-xs font-bold text-slate-600">Proje
                  <select value={form.requestId} onChange={(event) => setForm({ ...form, requestId: event.target.value, taskId: "" })} disabled={Boolean(editing)} className="form-control mt-1">
                    <option value="">Seçin</option>
                    {projects.map((project) => <option key={project.requestId} value={project.requestId}>#{project.requestId} {project.clientName}</option>)}
                  </select>
                </label>
                {form.direction === "EXPENSE" && <label className="text-xs font-bold text-slate-600">Görev
                  <select value={form.taskId} onChange={(event) => setForm({ ...form, taskId: event.target.value })} className="form-control mt-1">
                    <option value="">Proje geneli</option>
                    {(selectedProject?.tasks ?? []).map((task) => <option key={task.id} value={task.id}>{task.title}</option>)}
                  </select>
                </label>}
                <label className="text-xs font-bold text-slate-600">Ödeyen
                  <select value={form.paidBy} onChange={(event) => setForm({ ...form, paidBy: event.target.value as PaidBy })} disabled={form.direction === "INCOME" || Boolean(editing?.reimbursedAt)} className="form-control mt-1">
                    <option value="COMPANY">Firma</option>
                    <option value="WORKER">Usta (cebinden)</option>
                  </select>
                </label>
                {form.paidBy === "WORKER" && <label className="text-xs font-bold text-slate-600">Usta
                  <select value={form.workerId} onChange={(event) => setForm({ ...form, workerId: event.target.value })} disabled={Boolean(editing)} className="form-control mt-1">
                    <option value="">Seçin</option>
                    {workers.map((worker) => <option key={worker.id} value={worker.id}>{worker.name}</option>)}
                  </select>
                </label>}
                <label className="text-xs font-bold text-slate-600">Ödeme yöntemi
                  <select value={form.paymentMethod} onChange={(event) => setForm({ ...form, paymentMethod: event.target.value as PaymentMethod })} className="form-control mt-1">
                    <option value="CASH">Nakit</option>
                    <option value="BANK_TRANSFER">Banka havalesi</option>
                    <option value="CARD">Kart</option>
                  </select>
                </label>
                <label className="text-xs font-bold text-slate-600">KDV oranı (%)
                  <select value={form.vatRate} onChange={(event) => setForm({ ...form, vatRate: event.target.value })} className="form-control mt-1">
                    {vatRates.map((rate) => <option key={rate} value={rate}>%{rate}</option>)}
                  </select>
                </label>
                <label className="text-xs font-bold text-slate-600">Belge durumu
                  <select value={form.documentStatus} onChange={(event) => {
                    const documentStatus = event.target.value as DocumentStatus;
                    setForm({ ...form, documentStatus, vatRecoverable: documentStatus === "DOCUMENTED" ? form.vatRecoverable : false });
                  }} className="form-control mt-1">
                    <option value="PENDING">Belge bekleniyor</option>
                    <option value="DOCUMENTED">Belge mevcut</option>
                    <option value="MISSING">Belge yok</option>
                    <option value="UNKNOWN">Durum bilinmiyor</option>
                  </select>
                </label>
                <label className="text-xs font-bold text-slate-600">Belge türü
                  <select value={form.documentType} onChange={(event) => setForm({ ...form, documentType: event.target.value as DocumentType })} className="form-control mt-1">
                    <option value="INVOICE">Fatura</option>
                    <option value="RECEIPT">Fiş</option>
                    <option value="BANK_RECEIPT">Banka dekontu</option>
                    <option value="OTHER">Diğer belge</option>
                    <option value="NONE">Belge yok</option>
                  </select>
                </label>
                <label className="text-xs font-bold text-slate-600">Tutar
                  <input type="number" min="0" step="0.01" required disabled={Boolean(editing?.reimbursedAt)} value={form.amount} onChange={(event) => setForm({ ...form, amount: event.target.value })} className="form-control mt-1" />
                </label>
                <label className="inline-flex items-center gap-2 text-sm font-semibold sm:col-span-2">
                  <input type="checkbox" checked={form.amountIncludesVat} onChange={(event) => setForm({ ...form, amountIncludesVat: event.target.checked })} />
                  Girilen tutar KDV dahil
                </label>
                {form.direction === "EXPENSE" && form.documentStatus === "DOCUMENTED" && Number(form.vatRate) > 0 && <label className="inline-flex items-center gap-2 text-sm font-semibold sm:col-span-2">
                  <input type="checkbox" checked={form.vatRecoverable} onChange={(event) => setForm({ ...form, vatRecoverable: event.target.checked })} />
                  Bu giderin KDV&apos;si indirilebilir olarak işaretlensin
                </label>}
                <DateField label="Tarih" value={form.transactionDate} onChange={(value) => setForm({ ...form, transactionDate: value })} />
                <label className="text-xs font-bold text-slate-600 sm:col-span-2">Açıklama
                  <input value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} className="form-control mt-1" />
                </label>
                <label className="text-xs font-bold text-slate-600 sm:col-span-2">Belge / dekont fotoğrafı (isteğe bağlı)
                  <input key={receiptInputKey} type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => setReceiptFile(event.target.files?.[0] ?? null)} className="form-control mt-1" />
                </label>
              </div>
              <div className="grid grid-cols-3 gap-2 bg-[#f4f6f1] p-3 text-center text-sm">
                <div><p className="text-xs text-slate-500">KDV hariç</p><p className="font-bold">{money.format(preview.net)}</p></div>
                <div><p className="text-xs text-slate-500">KDV</p><p className="font-bold">{money.format(preview.vat)}</p></div>
                <div><p className="text-xs text-slate-500">Toplam</p><p className="font-black">{money.format(preview.gross)}</p></div>
              </div>
              <button type="submit" className="inline-flex items-center gap-2 bg-[#173f37] px-4 py-2 text-sm font-bold text-white">{editing ? <CheckCircle2 size={15} /> : <Plus size={15} />} {editing ? "Güncelle" : "Kaydet"}</button>
            </form>

            <div className="space-y-3">
              <h2 className="text-base font-black">İşlemler</h2>
              <div className="overflow-x-auto bg-white">
                <table className="w-full text-left text-sm">
                  <thead className="bg-[#f4f6f1] text-xs uppercase text-slate-600">
                    <tr><th className="px-3 py-2">Tarih</th><th className="px-3 py-2">Tür</th><th className="px-3 py-2">Açıklama</th><th className="px-3 py-2 text-right">Toplam</th><th className="px-3 py-2 text-right">KDV</th><th className="px-3 py-2">Durum</th><th className="px-3 py-2" /></tr>
                  </thead>
                  <tbody>
                    {transactions.length === 0 && <tr><td colSpan={7} className="px-3 py-6 text-center text-slate-500">Kayıt yok.</td></tr>}
                    {transactionsForPeriod.filter((item) => item.direction === (activeView === "income" ? "INCOME" : "EXPENSE")).map((item) => {
                      const isWorkerDebt = item.paidBy === "WORKER" && item.direction === "EXPENSE";
                      return (
                        <tr key={item.id} className={`border-t border-[#eef2ee] ${item.archivedAt ? "opacity-50" : ""}`}>
                          <td className="px-3 py-2">{formatDate(item.transactionDate)}</td>
                          <td className="px-3 py-2">{item.direction === "INCOME" ? "Gelir" : "Gider"}</td>
                          <td className="px-3 py-2">
                            <p>{item.description || `Talep #${item.requestId}`}</p>
                            <p className="text-xs text-slate-500">{paymentLabels[item.paymentMethod]}{item.paidBy === "WORKER" ? ` · ${workerName(item.workerId)}` : ""}</p>
                          </td>
                          <td className="px-3 py-2 text-right font-bold">{money.format(item.grossAmount)}</td>
                          <td className="px-3 py-2 text-right">{money.format(item.vatAmount)}</td>
                          <td className="px-3 py-2">
                            {isWorkerDebt && (item.reimbursedAt ? <Badge tone="green">{`Ödendi · ${item.reimbursementMethod === "BANK_TRANSFER" ? "Banka" : "Nakit"}`}</Badge> : <Badge tone="red">Usta borcu</Badge>)}
                            {item.source === "CUSTOMER" && <Badge tone="gray">Müşteri bildirimi</Badge>}
                            {item.needsReview && <Badge tone="gray">İncelenecek</Badge>}
                            <Badge tone={item.documentStatus === "DOCUMENTED" ? "green" : "gray"}>{`${documentStatusLabels[item.documentStatus]} · ${documentTypeLabels[item.documentType]}`}</Badge>
                            {item.vatRecoverable && <Badge tone="green">KDV indirilebilir</Badge>}
                            {item.receiptUrl && (
                              <a href={receiptHref(item.receiptUrl)} target="_blank" rel="noopener noreferrer" className="mt-1 inline-block text-xs font-bold text-[#245c51] underline">Belgeyi aç</a>
                            )}
                          </td>
                          <td className="px-3 py-2">
                            <div className="flex flex-wrap justify-end gap-2">
                              <button onClick={() => startEdit(item)} className="inline-flex items-center gap-1 text-xs font-bold text-[#245c51]" title="Kaydı düzenle"><Pencil size={14} /> Düzenle</button>
                              {item.source === "CUSTOMER" && item.needsReview && !item.archivedAt && (
                                <button onClick={() => run(() => api.patch(`/admin/finance/transactions/${item.id}`, { needsReview: false }), "Müşteri ödemesi onaylandı.")} className="inline-flex items-center gap-1 text-xs font-bold text-amber-700" title="Müşterinin bildirdiği ödemeyi onayla"><CheckCircle2 size={14} /> Ödemeyi onayla</button>
                              )}
                              {isWorkerDebt && !item.reimbursedAt && !item.archivedAt && (
                                item.needsReview ? (
                                  <button onClick={() => run(() => api.patch(`/admin/finance/transactions/${item.id}`, { needsReview: false }), "Kayıt incelendi.")} className="inline-flex items-center gap-1 text-xs font-bold text-amber-700" title="Kaydı incelendi olarak işaretle"><CheckCircle2 size={14} /> İncelendi</button>
                                ) : (
                                  <>
                                    <button onClick={() => run(() => api.post(`/admin/finance/transactions/${item.id}/reimburse`, { method: "CASH" }), "Usta ödemesi nakit kasasından yapıldı.")} className="inline-flex items-center gap-1 text-xs font-bold text-[#245c51]" title="Ustayı nakit kasasından öde"><RotateCcw size={14} /> Nakitle öde</button>
                                    <button onClick={() => run(() => api.post(`/admin/finance/transactions/${item.id}/reimburse`, { method: "BANK_TRANSFER" }), "Usta ödemesi banka hesabından yapıldı.")} className="inline-flex items-center gap-1 text-xs font-bold text-[#245c51]" title="Ustayı banka havalesiyle öde"><RotateCcw size={14} /> Bankadan öde</button>
                                  </>
                                )
                              )}
                              {isWorkerDebt && item.reimbursedAt && !item.archivedAt && (
                                <button onClick={() => run(() => api.post(`/admin/finance/transactions/${item.id}/unreimburse`, {}), "Usta ödemesi geri alındı.")} className="inline-flex items-center gap-1 text-xs font-bold text-amber-700" title="Ustaya yapılan ödemeyi geri al"><RotateCcw size={14} /> Ödemeyi geri al</button>
                              )}
                              {!item.archivedAt && (
                                <button onClick={() => run(() => api.patch(`/admin/finance/transactions/${item.id}`, { archived: true }), "Kayıt arşivlendi.")} className="inline-flex items-center gap-1 text-xs font-bold text-slate-600" title="Arşivle"><Archive size={14} /> Arşivle</button>
                              )}
                              {item.archivedAt && (
                                <button onClick={() => run(() => api.patch(`/admin/finance/transactions/${item.id}`, { archived: false }), "Kayıt arşivden çıkarıldı.")} className="inline-flex items-center gap-1 text-xs font-bold text-[#245c51]" title="Arşivden çıkar"><RotateCcw size={14} /> Arşivden çıkar</button>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </section>}

          {activeView === "projects" && <section className="space-y-4">
            <h2 className="text-base font-black">Projeler ve görevler</h2>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-slate-500">Projeler tarihe göre listelenir. Görevler usta atamasıyla otomatik oluşur; mali işlemler proje altında gösterilir.</p>
              <label className="flex items-center gap-2 text-xs font-bold text-slate-600">
                Talep eden
                <select value={clientFilter} onChange={(event) => setClientFilter(event.target.value)} className="border border-slate-300 bg-white px-2 py-1.5 text-sm font-normal text-slate-900">
                  <option value="">Tümü</option>
                  {clientNames.map((name) => <option key={name} value={name}>{name}</option>)}
                </select>
              </label>
            </div>
            {visibleProjects.length === 0 && <p className="text-sm text-slate-500">{projects.length === 0 ? "Henüz proje yok." : "Bu talep edene ait proje yok."}</p>}
            {visibleProjects.map((project) => (
              <article key={project.requestId} className={`bg-white p-4 ${project.archivedAt ? "opacity-60" : ""}`}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                <Link href={`/admin/activity?requestId=${project.requestId}`} title="İş kayıtlarında projeyi aç" className="flex min-w-0 flex-1 flex-wrap items-start justify-between gap-3 hover:text-[#245c51]">
                  <div>
                    <h3 className="text-base font-black">#{project.requestId} {project.clientName}</h3>
                    <p className="text-xs text-slate-500">{project.expertiseName} · {project.status}{project.archivedAt ? " · Arşivlenmiş" : ""}</p>
                  </div>
                  <div className="grid grid-cols-3 gap-4 text-right text-sm">
                    <div><p className="text-xs text-slate-500">Gelir (KDV hariç)</p><p className="font-bold">{money.format(project.profitability.revenue)}</p></div>
                    <div><p className="text-xs text-slate-500">Gider maliyeti</p><p className="font-bold">{money.format(project.profitability.expenses)}</p></div>
                    <div><p className="text-xs text-slate-500">Kâr / zarar</p><p className={`font-black ${project.profitability.profit < 0 ? "text-rose-700" : "text-emerald-700"}`}>{money.format(project.profitability.profit)}</p></div>
                                      </div>
                                      </Link>
                  {!project.archivedAt ? (
                    <button onClick={() => run(() => api.patch(`/admin/finance/projects/${project.requestId}`, { archived: true }), "Proje arşivlendi.")} className="inline-flex items-center gap-1 text-xs font-bold text-slate-600"><Archive size={14} /> Arşivle</button>
                  ) : (
                    <button onClick={() => run(() => api.patch(`/admin/finance/projects/${project.requestId}`, { archived: false }), "Proje arşivden çıkarıldı.")} className="inline-flex items-center gap-1 text-xs font-bold text-[#245c51]"><RotateCcw size={14} /> Arşivden çıkar</button>
                  )}
                </div>
                {project.tasks.length > 0 && (
                  <ul className="mt-3 divide-y divide-[#eef2ee] border-t border-[#eef2ee]">
                    {project.tasks.map((task) => (
                      <li key={task.id} className={`flex flex-wrap items-center justify-between gap-3 py-2 text-sm ${task.archivedAt ? "opacity-50" : ""}`}>
                        <div className="flex items-center gap-2">
                          <button onClick={() => run(() => api.patch(`/admin/finance/tasks/${task.id}`, { completed: task.status !== "COMPLETED" }), task.status === "COMPLETED" ? "Görev yeniden açıldı." : "Görev tamamlandı.")} aria-label={task.status === "COMPLETED" ? "Görevi yeniden aç" : "Görevi tamamla"} className="text-[#245c51]">
                            {task.status === "COMPLETED" ? <CheckCircle2 size={18} /> : <Circle size={18} />}
                          </button>
                          <span className={task.status === "COMPLETED" ? "line-through" : ""}>{task.title}</span>
                        </div>
                        <div className="flex flex-wrap items-center gap-3 text-xs">
                          <span>Harcama: <strong>{money.format(task.spent)}</strong> / Bütçe: {money.format(task.budgetTotal)}</span>
                          <span>Usta ücreti: {money.format(task.wagePaid)} / {money.format(task.estimatedCost)}</span>
                          <span>Malzeme bütçesi: {money.format(task.materialBudget)}</span>
                          {task.budgetStatus === "OVER_BUDGET" ? <Badge tone="red">Bütçe aşıldı</Badge> : <Badge tone="green">Bütçe içinde</Badge>}
                          {task.workerId !== null && task.wageRemaining > 0 && (
                            <>
                              <button onClick={() => run(() => api.post(`/admin/finance/tasks/${task.id}/wage-payments`, { method: "CASH" }), "Usta ücreti nakit kasasından ödendi.")} className="inline-flex items-center gap-1 font-bold text-[#245c51]" title="Kalan usta ücretini nakit kasasından öde"><RotateCcw size={14} /> Kalan ücreti nakitle öde ({money.format(task.wageRemaining)})</button>
                              <button onClick={() => run(() => api.post(`/admin/finance/tasks/${task.id}/wage-payments`, { method: "BANK_TRANSFER" }), "Usta ücreti banka hesabından ödendi.")} className="inline-flex items-center gap-1 font-bold text-[#245c51]" title="Kalan usta ücretini banka havalesiyle öde"><RotateCcw size={14} /> Bankadan öde</button>
                            </>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="mt-3 border-t border-[#eef2ee] pt-3">
                  <p className="mb-2 text-xs font-bold text-slate-600">Mali işlemler</p>
                  {transactions.filter((item) => item.requestId === project.requestId).length === 0 && <p className="text-xs text-slate-500">Bu projeye ait mali işlem yok.</p>}
                  <ul className="divide-y divide-[#eef2ee] text-sm">
                    {transactions.filter((item) => item.requestId === project.requestId).map((item) => (
                      <li key={item.id} className={item.archivedAt ? "opacity-50" : ""}>
                        <button type="button" onClick={() => startEdit(item)} title="Mali işlem kaydını aç" className="flex w-full flex-wrap items-center justify-between gap-3 py-2 text-left hover:bg-[#f7f8f5]">
                          <span className="flex flex-wrap items-center gap-2">
                            <span className="text-xs text-slate-500">{formatDate(item.transactionDate)}</span>
                            <Badge tone={item.direction === "INCOME" ? "green" : "red"}>{item.direction === "INCOME" ? "Gelir" : "Gider"}</Badge>
                            <span>{item.description || "Açıklama yok"}</span>
                            {item.taskId && <span className="text-xs text-slate-500">(görev #{item.taskId})</span>}
                            <Badge tone={item.documentStatus === "DOCUMENTED" ? "green" : "gray"}>{documentStatusLabels[item.documentStatus]}</Badge>
                            {item.vatRecoverable && <Badge tone="green">KDV indirilebilir</Badge>}
                            {item.archivedAt && <Badge tone="gray">Arşivlenmiş</Badge>}
                          </span>
                          <span className="flex flex-wrap items-center gap-3 text-xs">
                            <span className="text-slate-500">{item.paidBy === "WORKER" ? `Usta: ${workerName(item.workerId)}` : "Firma"} · {paymentLabels[item.paymentMethod]}</span>
                            <strong className={item.direction === "INCOME" ? "text-emerald-700" : "text-rose-700"}>{money.format(item.grossAmount)}</strong>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              </article>
            ))}
          </section>}

          {activeView === "documents" && <section className="space-y-4 bg-white p-4">
            <div>
              <h2 className="text-base font-black">Belge ve KDV kontrolü</h2>
              <p className="mt-1 text-sm text-slate-600">Belgesi bekleyen veya eksik olan kayıtları tamamlayın. KDV indirilebilirliği belge durumundan ayrı değerlendirilir.</p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-[#f4f6f1] text-xs uppercase text-slate-600">
                  <tr><th className="px-3 py-2">Tarih</th><th className="px-3 py-2">Kayıt</th><th className="px-3 py-2">Belge</th><th className="px-3 py-2">KDV</th><th className="px-3 py-2 text-right">Tutar</th><th className="px-3 py-2" /></tr>
                </thead>
                <tbody>
                  {transactionsForPeriod.filter((item) => item.documentStatus !== "DOCUMENTED" || (item.direction === "EXPENSE" && item.vatRate > 0 && !item.vatRecoverable)).map((item) => (
                    <tr key={item.id} className="border-t border-[#eef2ee]">
                      <td className="px-3 py-2">{formatDate(item.transactionDate)}</td>
                      <td className="px-3 py-2">{item.direction === "INCOME" ? "Gelir" : "Gider"} · {item.description || `Talep #${item.requestId}`}</td>
                      <td className="px-3 py-2"><Badge tone={item.documentStatus === "DOCUMENTED" ? "green" : "gray"}>{({ PENDING: "Belge bekleniyor", DOCUMENTED: "Belgeli", MISSING: "Belge yok", UNKNOWN: "Durum bilinmiyor" })[item.documentStatus]}</Badge></td>
                      <td className="px-3 py-2">{item.direction === "EXPENSE" ? item.vatRecoverable ? "İndirilebilir" : "İncelenmeli" : "Satış KDV'si"}</td>
                      <td className="px-3 py-2 text-right font-bold">{money.format(item.grossAmount)}</td>
                      <td className="px-3 py-2 text-right"><button onClick={() => startEdit(item)} className="inline-flex items-center gap-1 text-xs font-bold text-[#245c51]"><Pencil size={14} /> Düzenle</button></td>
                    </tr>
                  ))}
                  {transactionsForPeriod.every((item) => item.documentStatus === "DOCUMENTED" && (item.direction !== "EXPENSE" || item.vatRate === 0 || item.vatRecoverable)) && <tr><td colSpan={6} className="px-3 py-6 text-center text-slate-500">Belge kontrolü bekleyen kayıt yok.</td></tr>}
                </tbody>
              </table>
            </div>
          </section>}

          {activeView === "accounting" && <section className="space-y-4 bg-white p-4">
            <div>
              <h2 className="text-base font-black">Muhasebe defteri · {startMonth} – {endMonth}</h2>
              <p className="mt-1 text-sm text-slate-600">Bu görünüm aynı operasyon kayıtlarından türetilir; yalnızca belgeli, incelenmiş ve arşivlenmemiş işlemleri içerir.</p>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="border border-[#dce4dc] p-3"><p className="text-xs font-bold text-slate-500">Belgeli gelir (KDV hariç)</p><p className="mt-1 text-lg font-black text-emerald-700">{money.format(accountingIncome)}</p></div>
              <div className="border border-[#dce4dc] p-3"><p className="text-xs font-bold text-slate-500">Belgeli gider maliyeti</p><p className="mt-1 text-lg font-black text-rose-700">{money.format(accountingExpense)}</p></div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="bg-[#f4f6f1] text-xs uppercase text-slate-600">
                  <tr><th className="px-3 py-2">Tarih</th><th className="px-3 py-2">Yön</th><th className="px-3 py-2">Belge</th><th className="px-3 py-2">Ödeme</th><th className="px-3 py-2">KDV</th><th className="px-3 py-2 text-right">Tutar</th></tr>
                </thead>
                <tbody>
                  {accountingTransactions.map((item) => (
                    <tr key={item.id} className="border-t border-[#eef2ee]">
                      <td className="px-3 py-2">{formatDate(item.transactionDate)}</td>
                      <td className="px-3 py-2">{item.direction === "INCOME" ? "Gelir" : "Gider"} · #{item.requestId}</td>
                      <td className="px-3 py-2">{documentTypeLabels[item.documentType]}</td>
                      <td className="px-3 py-2">{paymentLabels[item.paymentMethod]}</td>
                      <td className="px-3 py-2">{item.vatRecoverable ? "İndirilebilir" : money.format(item.vatAmount)}</td>
                      <td className="px-3 py-2 text-right font-bold">{money.format(item.grossAmount)}</td>
                    </tr>
                  ))}
                  {accountingTransactions.length === 0 && <tr><td colSpan={6} className="px-3 py-6 text-center text-slate-500">Bu ay için muhasebe defterine girecek kayıt yok.</td></tr>}
                </tbody>
              </table>
            </div>
          </section>}
        </>}
      </div>
    </main>
  );
}
