"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, KeyRound, Save } from "lucide-react";
import { FormEvent, useEffect, useState } from "react";

import { api } from "../../../lib/api";

const TOKEN_KEY_BY_ROLE: Record<string, string> = {
  accountant: "ustatakvimi_admin_token",
  worker: "ustatakvimi_worker_token",
  customer: "ustatakvimi_customer_token"
};

export default function ChangePasswordPage() {
  const router = useRouter();
  const [role, setRole] = useState<string | null>(null);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    const storedRole = localStorage.getItem("ustatakvimi_account_role");
    if (!storedRole || !TOKEN_KEY_BY_ROLE[storedRole]) {
      router.replace("/login");
      return;
    }
    setRole(storedRole);
  }, [router]);

  async function savePassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null); setMessage(null);
    if (newPassword !== confirmPassword) {
      setError("Yeni şifreler eşleşmiyor.");
      return;
    }
    setSaving(true);
    try {
      const response = await api.post<{ token: string; role: string }>("/auth/change-password", { currentPassword, newPassword });
      const tokenKey = TOKEN_KEY_BY_ROLE[response.role];
      if (tokenKey) localStorage.setItem(tokenKey, response.token);
      setCurrentPassword(""); setNewPassword(""); setConfirmPassword("");
      setMessage("Şifreniz güncellendi.");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Şifre güncellenemedi.");
    } finally { setSaving(false); }
  }

  const homePath = role === "accountant" ? "/admin" : role === "worker" ? "/worker" : "/customer";

  return (
    <main className="min-h-screen bg-[#f4f6f1] text-[#172c28]">
      <header className="border-b border-[#dce4dc] bg-white"><div className="mx-auto flex max-w-3xl items-center gap-3 px-4 py-4 md:px-8"><Link href={homePath} aria-label="Geri dön" className="grid h-9 w-9 place-items-center border border-slate-200"><ArrowLeft size={17} /></Link><div><p className="text-xs font-bold uppercase tracking-[0.14em] text-[#b35e32]">Hesap</p><h1 className="text-xl font-black">Şifre değiştir</h1></div></div></header>
      <div className="mx-auto max-w-3xl px-4 py-7 md:px-8"><section className="border border-[#dce4dc] bg-white p-5 sm:p-7">
        <div className="flex items-start gap-3"><KeyRound className="mt-1 text-[#b35e32]" /><div><h2 className="text-lg font-black">Yeni şifre belirleyin</h2><p className="mt-1 text-sm text-slate-600">Şifrenizi unuttuysanız yönetici ile iletişime geçin; yönetici sizin için yeni bir şifre tanımlayacaktır.</p></div></div>
        {error && <p role="alert" className="mt-4 border-l-2 border-rose-600 bg-rose-50 px-3 py-2 text-sm text-rose-800">{error}</p>}
        {message && <p role="status" className="mt-4 border-l-2 border-emerald-700 bg-emerald-50 px-3 py-2 text-sm text-emerald-900">{message}</p>}
        <form onSubmit={savePassword} className="mt-5 space-y-4">
          <label className="block text-sm font-semibold">Mevcut şifre<input required type="password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} className="form-control mt-1" autoComplete="current-password" /></label>
          <label className="block text-sm font-semibold">Yeni şifre<input required minLength={8} type="password" value={newPassword} onChange={(event) => setNewPassword(event.target.value)} className="form-control mt-1" autoComplete="new-password" /></label>
          <label className="block text-sm font-semibold">Yeni şifre (tekrar)<input required minLength={8} type="password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} className="form-control mt-1" autoComplete="new-password" /></label>
          <button disabled={saving} className="inline-flex items-center gap-2 bg-[#173f37] px-4 py-3 font-bold text-white disabled:opacity-50"><Save size={16} />{saving ? "Kaydediliyor..." : "Şifreyi güncelle"}</button>
        </form>
      </section></div>
    </main>
  );
}
