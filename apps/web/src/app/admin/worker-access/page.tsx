"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, KeyRound, Save } from "lucide-react";
import { FormEvent, useEffect, useState } from "react";

import { api } from "../../../lib/api";

interface Worker { id: number; workerId?: number; name: string; email?: string | null; expertiseName?: string }
interface Accountant { id: number; email: string; displayName: string; isActive: boolean; hasAdminAccess: boolean; createdAt: string }

function AccountantRow({ accountant, onChanged, onError, onMessage }: { accountant: Accountant; onChanged: () => Promise<void>; onError: (text: string) => void; onMessage: (text: string) => void }) {
  const [newPassword, setNewPassword] = useState("");
  const [busy, setBusy] = useState(false);

  async function toggleActive() {
    setBusy(true);
    try {
      await api.patch(`/admin/manage/accountants/${accountant.id}`, { isActive: !accountant.isActive });
      onMessage(`${accountant.displayName} ${accountant.isActive ? "pasifleştirildi" : "aktifleştirildi"}.`);
      await onChanged();
    } catch (toggleError) {
      onError(toggleError instanceof Error ? toggleError.message : "Durum güncellenemedi.");
    } finally { setBusy(false); }
  }

  async function toggleAdminAccess() {
    setBusy(true);
    try {
      await api.patch(`/admin/manage/accountants/${accountant.id}`, { hasAdminAccess: !accountant.hasAdminAccess });
      onMessage(`${accountant.displayName} ${accountant.hasAdminAccess ? "için admin yetkisi kaldırıldı" : "için admin yetkisi verildi"}.`);
      await onChanged();
    } catch (toggleError) {
      onError(toggleError instanceof Error ? toggleError.message : "Yetki güncellenemedi.");
    } finally { setBusy(false); }
  }

  async function resetPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    try {
      await api.post(`/admin/manage/accountants/${accountant.id}/reset-password`, { password: newPassword });
      setNewPassword("");
      onMessage(`${accountant.displayName} için şifre yenilendi.`);
    } catch (resetError) {
      onError(resetError instanceof Error ? resetError.message : "Şifre yenilenemedi.");
    } finally { setBusy(false); }
  }

  return (
    <li className="border border-[#dce4dc] p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><p className="font-bold">{accountant.displayName}</p><p className="text-xs text-slate-500">{accountant.email} · {accountant.isActive ? "Aktif" : "Pasif"} · {accountant.hasAdminAccess ? "Admin yetkili" : "Standart yetki"}</p></div>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy} onClick={toggleAdminAccess} className="border border-[#dce4dc] px-3 py-2 text-sm font-bold text-[#8e4929] disabled:opacity-50">{accountant.hasAdminAccess ? "Admin yetkisini kaldır" : "Admin yetkisi ver"}</button>
          <button type="button" disabled={busy} onClick={toggleActive} className="border border-[#dce4dc] px-3 py-2 text-sm font-bold text-[#245c51] disabled:opacity-50">{accountant.isActive ? "Pasifleştir" : "Aktifleştir"}</button>
        </div>
      </div>
      <form onSubmit={resetPassword} className="mt-3 flex flex-wrap items-end gap-2">
        <label className="flex-1 text-xs font-semibold">Yeni şifre (en az 8 karakter)<input required minLength={8} type="password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} className="form-control mt-1" autoComplete="new-password" /></label>
        <button type="submit" disabled={busy} className="inline-flex items-center gap-2 bg-[#173f37] px-3 py-2 text-sm font-bold text-white disabled:opacity-50"><KeyRound size={14} /> Şifre sıfırla</button>
      </form>
    </li>
  );
}

export default function WorkerAccessPage() {
  const router = useRouter();
  const [workers, setWorkers] = useState<Worker[]>([]);
  const [workerId, setWorkerId] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [canManage, setCanManage] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);

  async function loadWorkers() {
    setLoading(true);
    try {
      const response = await api.get<{ workers: Worker[] }>("/admin/manage/workers");
      setWorkers(response.workers ?? []);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Usta listesi yüklenemedi.");
    } finally { setLoading(false); }
  }

  useEffect(() => {
    if (!localStorage.getItem("ustatakvimi_admin_token")) {
      router.replace("/login");
      return;
    }
    setIsAdmin(localStorage.getItem("ustatakvimi_account_role") === "admin");
    api.get<{ adminAccess: boolean }>("/auth/session")
      .then((session) => setCanManage(session.adminAccess))
      .catch(() => setCanManage(false));
    void loadWorkers();
    void loadAccountants();
  }, [router]);

  const selectedWorker = workers.find((worker) => String(worker.id ?? worker.workerId) === workerId);

  const [accountantName, setAccountantName] = useState("");
  const [accountantEmail, setAccountantEmail] = useState("");
  const [accountantPassword, setAccountantPassword] = useState("");
  const [accountantAdminAccess, setAccountantAdminAccess] = useState(false);
  const [savingAccountant, setSavingAccountant] = useState(false);
  const [accountants, setAccountants] = useState<Accountant[]>([]);

  async function loadAccountants() {
    try {
      const response = await api.get<{ accountants: Accountant[] }>("/admin/manage/accountants");
      setAccountants(response.accountants ?? []);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Maliyeci listesi yüklenemedi.");
    }
  }

  async function saveAccountant(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSavingAccountant(true); setError(null); setMessage(null);
    try {
      await api.post("/admin/manage/accountants", { displayName: accountantName, email: accountantEmail, password: accountantPassword, hasAdminAccess: accountantAdminAccess });
      setMessage(`${accountantName} için maliyeci hesabı oluşturuldu.`);
      setAccountantName(""); setAccountantEmail(""); setAccountantPassword(""); setAccountantAdminAccess(false);
      await loadAccountants();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Maliyeci hesabı oluşturulamadı.");
    } finally { setSavingAccountant(false); }
  }

  async function saveAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!workerId || !canManage) return;
    setSaving(true); setError(null); setMessage(null);
    try {
      await api.put(`/admin/manage/workers/${workerId}/account`, { email, password });
      setPassword("");
      setMessage(`${selectedWorker?.name ?? "Usta"} için giriş bilgileri kaydedildi.`);
      await loadWorkers();
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Giriş bilgileri kaydedilemedi.");
    } finally { setSaving(false); }
  }

  return (
    <main className="min-h-screen bg-[#f4f6f1] text-[#172c28]">
      <header className="border-b border-[#dce4dc] bg-white"><div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-4 md:px-8"><Link href="/admin" aria-label="Yönetim paneline dön" className="grid h-9 w-9 place-items-center border border-slate-200"><ArrowLeft size={17} /></Link><div><p className="text-xs font-bold uppercase tracking-[0.14em] text-[#b35e32]">Yönetim</p><h1 className="text-xl font-black">Usta giriş bilgileri</h1></div></div></header>
      <div className="mx-auto max-w-3xl px-4 py-7 md:px-8"><section className="border border-[#dce4dc] bg-white p-5 sm:p-7"><div className="flex items-start gap-3"><KeyRound className="mt-1 text-[#b35e32]" /><div><h2 className="text-lg font-black">Usta hesabı tanımla</h2><p className="mt-1 text-sm text-slate-600">Usta, bu e-posta ve şifreyle giriş yaparak kendisine atanan işleri görür.</p></div></div>
          {error && <p role="alert" className="mt-4 border-l-2 border-rose-600 bg-rose-50 px-3 py-2 text-sm text-rose-800">{error}</p>}
          {message && <p role="status" className="mt-4 border-l-2 border-emerald-700 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">{message}</p>}
          {loading ? <p className="mt-5 text-sm text-slate-600">Ustalar yükleniyor...</p> : <form onSubmit={saveAccount} className="mt-5 space-y-4">
            {!canManage && <p className="border-l-2 border-[#b35e32] bg-[#fbf3ec] px-3 py-2 text-sm text-[#8e4929]">Bu bilgileri değiştirmek için admin yetkisi gerekir.</p>}
            <fieldset disabled={!canManage} className="space-y-4">
            <label className="block text-sm font-semibold">Usta<select required value={workerId} onChange={(event) => { const nextId = event.target.value; const worker = workers.find((item) => String(item.id ?? item.workerId) === nextId); setWorkerId(nextId); setEmail(worker?.email ?? ""); setPassword(""); }} className="form-control mt-1"><option value="">Usta seçin</option>{workers.map((worker) => <option key={worker.id ?? worker.workerId} value={worker.id ?? worker.workerId}>{worker.name}{worker.expertiseName ? ` · ${worker.expertiseName}` : ""}</option>)}</select></label>
            {selectedWorker && <p className="text-xs text-slate-500">Mevcut giriş e-postası: {selectedWorker.email || "Tanımlanmamış"}</p>}
            <label className="block text-sm font-semibold">Giriş e-postası<input required type="email" value={email} onChange={(event) => setEmail(event.target.value)} className="form-control mt-1" autoComplete="username" /></label>
            <label className="block text-sm font-semibold">Yeni şifre<input required minLength={8} type="password" value={password} onChange={(event) => setPassword(event.target.value)} className="form-control mt-1" autoComplete="new-password" /></label>
            <button disabled={saving || !workerId} className="inline-flex items-center gap-2 bg-[#173f37] px-4 py-3 font-bold text-white disabled:opacity-50"><Save size={16} />{saving ? "Kaydediliyor..." : "Giriş bilgilerini kaydet"}</button>
          </fieldset></form>}
        </section>

        {isAdmin && <section className="mt-7 border border-[#dce4dc] bg-white p-5 sm:p-7"><div className="flex items-start gap-3"><KeyRound className="mt-1 text-[#b35e32]" /><div><h2 className="text-lg font-black">Maliyeci hesabı oluştur</h2><p className="mt-1 text-sm text-slate-600">Maliyeci, finans modülünü ve yönetim verilerini görüntüler; yönetim kayıtlarını değiştiremez. Admin yetkisi verilirse usta erişimi, talep ve uzmanlık işlemlerini de yapabilir.</p></div></div>
          <form onSubmit={saveAccountant} className="mt-5 space-y-4">
            <label className="block text-sm font-semibold">Ad soyad<input required minLength={2} value={accountantName} onChange={(event) => setAccountantName(event.target.value)} className="form-control mt-1" autoComplete="off" /></label>
            <label className="block text-sm font-semibold">Giriş e-postası<input required type="email" value={accountantEmail} onChange={(event) => setAccountantEmail(event.target.value)} className="form-control mt-1" autoComplete="off" /></label>
            <label className="block text-sm font-semibold">Şifre<input required minLength={8} type="password" value={accountantPassword} onChange={(event) => setAccountantPassword(event.target.value)} className="form-control mt-1" autoComplete="new-password" /></label>
            <label className="flex items-center gap-2 text-sm font-semibold"><input type="checkbox" checked={accountantAdminAccess} onChange={(event) => setAccountantAdminAccess(event.target.checked)} className="h-4 w-4" /> Admin yetkisi ver</label>
            <button disabled={savingAccountant} className="inline-flex items-center gap-2 bg-[#173f37] px-4 py-3 font-bold text-white disabled:opacity-50"><Save size={16} />{savingAccountant ? "Oluşturuluyor..." : "Maliyeci hesabı oluştur"}</button>
          </form>
        </section>}

        {isAdmin && <section className="mt-7 border border-[#dce4dc] bg-white p-5 sm:p-7"><h2 className="text-lg font-black">Maliyeci hesapları</h2>
          <p className="mt-1 text-sm text-slate-600">Maliyeci şifresini unuttuysa yönetici buradan yeni şifre belirler. Maliyecinin kendi şifresini değiştirmesi için hesabına giriş yapıp &quot;Şifre&quot; bağlantısını kullanması yeterlidir. Pasif hesaplar giriş yapamaz ve açık oturumları hemen kapanır.</p>
          {accountants.length === 0 ? <p className="mt-4 text-sm text-slate-500">Henüz maliyeci hesabı yok.</p> : <ul className="mt-4 space-y-3">{accountants.map((accountant) => <AccountantRow key={accountant.id} accountant={accountant} onChanged={loadAccountants} onError={setError} onMessage={setMessage} />)}</ul>}
        </section>}</div>
    </main>
  );
}
