import Link from "next/link";
import { ArrowLeft, BriefcaseBusiness, FileCheck2, HardHat, Landmark } from "lucide-react";

const sections = [
  {
    title: "Yönetici",
    icon: BriefcaseBusiness,
    text: "Proje ve görev maliyetlerini, gelir ve gider kayıtlarını yönetir. İşçi masraflarını inceler, gerekirse bilgileri düzeltir ve onaylanan işçi harcamalarını nakit veya banka yoluyla geri öder."
  },
  {
    title: "Muhasebeci",
    icon: Landmark,
    text: "Finans kayıtlarına ve raporlara erişir. Yönetim ve talep verilerini varsayılan olarak görüntüler; bu kayıtları değiştirmek için ayrıca yönetici yetkisi gerekir."
  },
  {
    title: "İşçi",
    icon: HardHat,
    text: "Kendi işine bağlı malzeme ve gider bildirimini yapar; ödeme yöntemini nakit, banka veya kart olarak seçebilir ve varsa belge fotoğrafı ekler. Bildirim yönetici incelemesine düşer."
  }
];

export default function FinanceGuidePage() {
  return (
    <main className="min-h-screen bg-[#f4f6f1] text-[#172c28]">
      <header className="border-b border-[#dce4dc] bg-white">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-4 md:px-8">
          <Link href="/admin/finance" aria-label="Finansa dön" className="grid h-9 w-9 place-items-center border border-slate-200 text-slate-700 hover:bg-slate-50"><ArrowLeft size={17} /></Link>
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.14em] text-[#b35e32]">Maliyet &amp; finans</p>
            <h1 className="text-xl font-black">Kullanım rehberi</h1>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-5xl px-4 py-7 md:px-8">
        <section className="border-b border-[#cbd7ce] pb-6">
          <h2 className="text-2xl font-black">Her iş ve harcama tek kayıtta izlenir</h2>
          <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-700">Operasyonel kayıt yapılan işi, gerçek tutarı ve ödemeyi takip eder. Belge ve KDV bilgileri aynı kayda eklenir; raporlar bu bilgilere göre ayrışır. Aynı işlem için ikinci bir kayıt açmayın.</p>
        </section>

        <section className="grid gap-5 border-b border-[#cbd7ce] py-6 md:grid-cols-3">
          {sections.map(({ title, icon: Icon, text }) => (
            <article key={title} className="border-l-2 border-[#b35e32] pl-4">
              <h3 className="flex items-center gap-2 font-black"><Icon size={17} className="text-[#245c51]" />{title}</h3>
              <p className="mt-2 text-sm leading-6 text-slate-700">{text}</p>
            </article>
          ))}
        </section>

        <section className="grid gap-7 border-b border-[#cbd7ce] py-6 md:grid-cols-2">
          <div>
            <h3 className="flex items-center gap-2 font-black"><FileCheck2 size={17} className="text-[#245c51]" />Belge ve KDV</h3>
            <ul className="mt-3 space-y-2 text-sm leading-6 text-slate-700">
              <li><strong>Belge durumu:</strong> Bekleniyor, mevcut, yok veya bilinmiyor olarak kaydedilir. Belge türü ayrıca fatura, fiş, banka dekontu, diğer veya yok şeklinde seçilir.</li>
              <li><strong>İndirilebilir KDV:</strong> Yalnızca giderlerde, belge mevcut olarak işaretlendiğinde seçilebilir. Belgenin vergi açısından uygunluğunu muhasebeci doğrulamalıdır.</li>
              <li>Belgesiz gider de kaydedilir; ödeme yöntemi nakit, banka veya kart olabilir. Belge yokluğu KDV indirimi anlamına gelmez.</li>
              <li>Her tahsilat ayrı gelir hareketi olarak kaydedilir; ödeme yöntemi ile belge durumu birbirinden bağımsızdır. Özet, belgeli gelirlerde girilmiş KDV tutarını toplar; banka dekontu ödeme kanıtıdır ve tek başına vergi belgesi uygunluğunu doğrulamaz.</li>
              <li>Henüz tahsil edilmemiş faturalar ve tek faturaya bağlı birden çok kısmi tahsilat bu sürümde ayrı alacak kaydı olarak izlenmez.</li>
            </ul>
          </div>
          <div>
            <h3 className="font-black">Finans görünümleri</h3>
            <ul className="mt-3 space-y-2 text-sm leading-6 text-slate-700">
              <li><strong>Özet:</strong> Dönem bakiyeleri, KDV ve gelir-gider raporları.</li>
              <li><strong>Gelir / faturalar:</strong> Gelir kayıtları ve fatura durumları.</li>
              <li><strong>Giderler:</strong> Projeye veya göreve bağlı harcamalar ve ödemeler.</li>
              <li><strong>Projeler:</strong> Proje bütçesi, işçilik ve malzeme maliyetleri.</li>
              <li><strong>Belge kontrolü:</strong> Belgesi tamamlanacak veya KDV durumu gözden geçirilecek kayıtlar.</li>
              <li><strong>Muhasebe defteri:</strong> Aynı kayıtlardan türetilen; belgeli, incelenmiş ve arşivlenmemiş işlemler.</li>
              <li><strong>Kasa / banka hareketleri:</strong> Elden Nakit yalnızca aktarımda kaynak hesap olarak seçilir ve özet bakiyesinde Nakit ile birleştirilir. Projesiz açılış bakiyesi, diğer gelir/gider ve Nakit/Banka aktarımları kaydedilebilir. Açılış bakiyesi gelir sayılmaz; hesap aktarımı toplam gelir veya gideri değiştirmez.</li>
            </ul>
          </div>
        </section>

        <section className="border-b border-[#cbd7ce] py-6">
          <h3 className="font-black">Dönem özeti</h3>
          <p className="mt-2 text-sm leading-6 text-slate-700">Özet ekranında tek ay, son üç ay veya özel ay aralığı seçilebilir. Kasa ve banka bakiyeleri dönem başı/sonu olarak; proje ve projesiz akışlar ay ay ayrı gösterilir. KDV toplamı dönemler arasında birleştirilmez, her ay ayrı raporlanır.</p>
        </section>

        <p className="py-5 text-xs leading-5 text-slate-600">Bu ekran kayıt ve takip içindir; vergi beyanı veya KDV indirimi kararlarının yerine geçmez. Belge türü ve vergi uygulamasını muhasebecinizle doğrulayın.</p>
        <Link href="/admin/finance" className="inline-flex items-center gap-2 bg-[#173f37] px-4 py-2.5 text-sm font-bold text-white">Finans ekranına dön</Link>
      </div>
    </main>
  );
}