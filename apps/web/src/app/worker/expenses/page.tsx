"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Camera, Receipt, Send } from "lucide-react";
import { FormEvent, useEffect, useState } from "react";

import { api } from "../../../lib/api";
import { formatDate } from "../../../lib/date-format";

interface ExpenseTask {
  id: number;
  title: string;
  status: "OPEN" | "COMPLETED";
}
interface ExpenseProject {
  requestId: number;
  tasks: ExpenseTask[];
}
interface WorkerExpense {
  id: number;
  requestId: number;
  taskId: number | null;
  amount: number;
  paymentMethod: "CASH" | "CARD" | "BANK_TRANSFER";
  description: string;
  receiptUrl: string | null;
  transactionDate: string;
  reimbursed: boolean;
}
interface ExpenseProjectsResponse { projects: ExpenseProject[] }
interface WorkerExpensesResponse { expenses: WorkerExpense[] }

const ACCEPTED_RECEIPT_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_RECEIPT_BYTES = 8 * 1024 * 1024;

export default function WorkerExpensesPage() {
  const router = useRouter();
  const [projects, setProjects] = useState<ExpenseProject[]>([]);
  const [expenses, setExpenses] = useState<WorkerExpense[]>([]);
  const [requestId, setRequestId] = useState("");
  const [amount, setAmount] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<"CASH" | "BANK_TRANSFER" | "CARD">("CASH");
  const [description, setDescription] = useState("");
  const [receipt, setReceipt] = useState<File | null>(null);
  const [receiptInputKey, setReceiptInputKey] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  async function loadData() {
    setLoading(true);
    try {
      const [projectResponse, expenseResponse] = await Promise.all([
        api.get<ExpenseProjectsResponse>("/worker/expense-projects"),
        api.get<WorkerExpensesResponse>("/worker/expenses")
      ]);
      setProjects(projectResponse.projects ?? []);
      setExpenses(expenseResponse.expenses ?? []);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Gider bilgileri yüklenemedi.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!localStorage.getItem("ustatakvimi_worker_token")) {
      router.replace("/login");
      return;
    }
    void loadData();
  }, [router]);

  function handleReceiptChange(file: File | null) {
    setError(null);
    if (file && !ACCEPTED_RECEIPT_TYPES.includes(file.type)) {
      setReceipt(null);
      setError("Fotoğraf JPEG, PNG veya WebP formatında olmalıdır.");
      return;
    }
    if (file && file.size > MAX_RECEIPT_BYTES) {
      setReceipt(null);
      setError("Fotoğraf en fazla 8 MB olabilir.");
      return;
    }
    setReceipt(file);
  }

  function resetForm() {
    setRequestId("");
    setAmount("");
    setPaymentMethod("CASH");
    setDescription("");
    setReceipt(null);
    setReceiptInputKey((key) => key + 1);
  }

  async function submitExpense(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    setMessage(null);
    try {
      const body = new FormData();
      body.append("requestId", requestId);
      body.append("amount", amount);
      body.append("paymentMethod", paymentMethod);
      body.append("description", description);
      if (receipt) body.append("receipt", receipt);
      await api.postForm("/worker/expenses", body);
      setMessage("Gider bildirildi. Yönetici inceleyecek.");
      resetForm();
      await loadData();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Gider kaydedilemedi.");
    } finally {
      setSaving(false);
    }
  }

  function logout() {
    localStorage.removeItem("ustatakvimi_worker_token");
    localStorage.removeItem("ustatakvimi_account_name");
    localStorage.removeItem("ustatakvimi_account_role");
    router.push("/login");
  }

  return (
    <main className="min-h-screen bg-[#f4f6f1] text-[#172c28]">
      <header className="border-b border-[#dce4dc] bg-white">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-4 md:px-8">
          <div className="flex items-center gap-3"><Link href="/worker" aria-label="Geri" className="grid h-9 w-9 place-items-center border border-slate-200"><ArrowLeft size={17} /></Link><div><p className="text-xs font-bold uppercase tracking-[0.14em] text-[#b35e32]">Usta çalışma alanı</p><h1 className="text-xl font-black">Gider bildirimi</h1></div></div>
          <button onClick={logout} className="text-sm font-semibold text-slate-600">Çıkış</button>
        </div>
      </header>
      <div className="mx-auto max-w-5xl px-4 py-7 md:px-8">
        <div className="mb-5"><h2 className="text-2xl font-black">Harcama bildir</h2><p className="mt-1 text-sm text-slate-600">Malzeme veya gider belgesini ekleyin, tutarı ve ödeme yöntemini girin. KDV ve belge uygunluğunu yönetici inceler.</p></div>
        {error && <p role="alert" className="mb-4 border-l-2 border-rose-600 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</p>}
        {message && <p role="status" className="mb-4 border-l-2 border-emerald-700 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">{message}</p>}

        <form onSubmit={submitExpense} className="grid gap-4 border border-[#dce4dc] bg-white p-5 sm:p-6">
          <label className="text-sm font-semibold">Fotoğraf (isteğe bağlı)
            <span className="mt-1 flex cursor-pointer items-center justify-center gap-2 border-2 border-dashed border-[#c8d3c8] px-4 py-6 text-sm font-semibold text-[#397568]">
              <Camera size={18} />{receipt ? receipt.name : "Fatura veya iskonto fotoğrafı çek / seç"}
              <input key={receiptInputKey} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" className="sr-only" onChange={(event) => handleReceiptChange(event.target.files?.[0] ?? null)} />
            </span>
          </label>

          <label className="text-sm font-semibold">Proje
            <select required value={requestId} onChange={(event) => setRequestId(event.target.value)} className="form-control mt-1">
              <option value="">Proje seçin</option>
              {projects.map((project) => <option key={project.requestId} value={project.requestId}>Talep #{project.requestId}</option>)}
            </select>
          </label>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-sm font-semibold">Tutar (€)
              <input required type="number" min="0.01" step="0.01" inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} className="form-control mt-1" />
            </label>
            <div>
              <span className="text-sm font-semibold">Ödeme yöntemi</span>
              <div role="group" aria-label="Ödeme yöntemi" className="mt-1 grid grid-cols-3 border border-[#dce4dc]">
                <button type="button" aria-pressed={paymentMethod === "CASH"} onClick={() => setPaymentMethod("CASH")} className={`px-3 py-2 text-sm font-semibold ${paymentMethod === "CASH" ? "bg-[#173f37] text-white" : "bg-white text-slate-600"}`}>Nakit</button>
                <button type="button" aria-pressed={paymentMethod === "BANK_TRANSFER"} onClick={() => setPaymentMethod("BANK_TRANSFER")} className={`px-3 py-2 text-sm font-semibold ${paymentMethod === "BANK_TRANSFER" ? "bg-[#173f37] text-white" : "bg-white text-slate-600"}`}>Banka</button>
                <button type="button" aria-pressed={paymentMethod === "CARD"} onClick={() => setPaymentMethod("CARD")} className={`px-3 py-2 text-sm font-semibold ${paymentMethod === "CARD" ? "bg-[#173f37] text-white" : "bg-white text-slate-600"}`}>Kart</button>
              </div>
            </div>
          </div>

          <label className="text-sm font-semibold">Açıklama
            <input maxLength={500} value={description} onChange={(event) => setDescription(event.target.value)} className="form-control mt-1" placeholder="Örn. PVC dirsek, 2 adet" />
          </label>

          <button disabled={saving || !projects.length} className="inline-flex items-center justify-center gap-2 bg-[#173f37] px-4 py-3 font-bold text-white disabled:opacity-60"><Send size={16} />{saving ? "Gönderiliyor..." : "Gideri bildir"}</button>
        </form>

        <section className="mt-8">
          <h3 className="mb-3 text-lg font-black">Bildirdiğim giderler</h3>
          {loading ? <p className="text-sm text-slate-600">Yükleniyor...</p> : expenses.length === 0 ? <div className="border border-dashed border-[#c8d3c8] bg-white p-6 text-center text-sm text-slate-600"><Receipt className="mx-auto mb-2 text-[#397568]" />Henüz gider bildirmediniz.</div> : <ul className="divide-y divide-[#dce4dc] border border-[#dce4dc] bg-white">
            {expenses.map((expense) => <li key={expense.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
              <div>
                <p className="font-semibold">{formatDate(expense.transactionDate)} · Talep #{expense.requestId}</p>
                <p className="text-slate-600">{expense.description || (expense.paymentMethod === "BANK_TRANSFER" ? "Banka ile ödeme" : expense.paymentMethod === "CARD" ? "Kart ile ödeme" : "Nakit ödeme")}</p>
              </div>
              <div className="text-right">
                <p className="font-bold">{new Intl.NumberFormat("tr-TR", { style: "currency", currency: "EUR" }).format(Number(expense.amount))}</p>
                <span className={`text-xs font-bold ${expense.reimbursed ? "text-emerald-700" : "text-amber-800"}`}>{expense.reimbursed ? "Ödendi" : "Bekliyor"}</span>
              </div>
            </li>)}
          </ul>}
        </section>
      </div>
    </main>
  );
}
