UstaTakvimi — Kısa Versiyon
UstaTakvimi, inşaat ve tadilat ekiplerinin müşteri taleplerini ve işçileri koordine etmesine yardımcı olur. Müşteriler bir ustalık dalı seçer, günlük müsaitliği gösteren bir takvimi kontrol eder ve bir hesap olup olmadan bir iş talebi gönderir. Bir yönetici talepleri gözden geçirir, işçileri ve ustalık dallarını yönetir ve işçileri belirli günlere atar. İşçiler atanan işleri görebilir ve ilerlemeyi bildirebilir; müşteriler bu bildirimleri takip edebilir ve yorum bırakabilir.

Uygulama, tek bir kod tabanı içinde ayrı özellik alanları olarak düzenlenmiş bir Next.js web uygulaması, bir Express API ve bir MySQL veritabanı olarak geliştirilmiştir. Bu yapı, erken aşamada çalıştırmayı ve bakımı nispeten kolay hale getirir. Başlıca dezavantajları şunlardır: planlama bütün günler esasına dayanır, bazı iş mantığı büyük rota (route) dosyaları içinde yoğunlaşmıştır ve proje daha güçlü otomatik testler ile daha belirgin üretim güvenlik uygulamalarından faydalanır.

Daha Detaylı Versiyon
Uygulama Ne Yapar
UstaTakvimi, inşaat ve tadilat işleri için müşteri talebini bir işçi ekibiyle buluşturur. Tipik akış şöyledir:

Bir müşteri boya, sıhhi tesisat veya elektrik işleri gibi bir ustalık dalı seçer.
Günleri müsait, sınırlı veya dolmuş olarak işaretleyen bir takvimden tarih seçer.
Tarih aralığını, tahmini işçi sayısını, iş detaylarını ve iletişim bilgilerini gönderir. Misafir olarak veya bir hesap oluşturarak gönderim yapabilir.
Bir yönetici talebi gözden geçirir ve aktif, uygun niteliklere sahip işçileri—ya tüm tarih aralığı için ya da gün gün—atayarak değerlendirir.
İşçiler atamalarını görür ve her atanan iş günü için ilerlemeyi ve bir iş notunu kayıt altına alır.
Hesap olan müşteriler, taleplerinin durumunu ve işçilerin notlarını görebilir; bir talep için bir puanlama ve yorum bırakabilir. Yöneticiler talepleri, iş notlarını ve müşteri geri bildirimlerini gözden geçirebilir.
Sistem Tasarımı, Basit Dille
Web uygulaması: Next.js ve React; müşteri, yönetici ve işçi ekranlarını sağlar. Müsaitlik ve planlama takvimleri için FullCalendar, stillendirme için ise Tailwind CSS kullanılır.
API: Express sunucusu, web uygulamasından gelen talepleri alır, girdileri denetler, iş kurallarını uygular ve verileri okur veya değiştirir. API kodu; talepler, atamalar, müsaitlik, hesaplar, işçiler ve yönetişim gibi özellik alanlarına gruplanmıştır.
Veritabanı: MySQL, kalıcı tek doğru kaynaktır. Müşterileri, hesapları, ustalık dallarını, işçileri, talepleri, günlük atamaları, iş güncellemelerini, incelemeleri ve saha-image referanslarını depolar.
Paylaşılan kod: packages/shared çalışma alanı; ortak durum değerlerini ve API sözleşme tiplerini içerir.
Çakışma önleme: Bir atama, belirli bir işçi ve tarih için saklanır. Bir veritabanı benzersizlik kuralı, yöneticiler eş zamanlı değişiklik gönderse bile aynı işçinin aynı günde iki işe atanmasını engeller.
Geliştirme düşüş noktası (fallback): MySQL üretim dışında kullanılamadığında, API yerleşik örnek verileri ve bellek içi değişiklikleri kullanabilir. Bu yerel demoları kolaylaştırır, ancak bu düşüş değişiklikleri kalıcı değildir. Üretim yapılandırması için veritabanı ve güvenlik ayarları gerekir.
Yüklenebilir deneyim: Web uygulaması bir PWA manifestosu ve bir hizmet işçisi (service worker) içerir. Seçili web varlıklarını önbelleğe alır ve bazı çevrimdışı durumlarda önbelleğe alınmış bir sayfaya düşebilir, ancak API destekli özellikler yine de sunucuya ihtiyaç duyar.
Genel yapı için README.md, architecture.md ve schema.sql dosyalarına bakın.

Kullanıcı Bazlı Özellikler
Müşteriler

İşçilerin kimliklerini halka açık takvimde görmeden ustalık dallarını gezebilir ve günlük müsaitliği görüntüleyebilir.
Misafir olarak veya bir hesapla talep gönderebilir.
Giriş yaptıklarında taleplerini ve iş raporlarını görebilir.
Bir işçi iş notu girdikten sonra puanlama ve yorum bırakabilir.
Yöneticiler

Talepleri gözden geçirir ve işçi atamaları yapar; farklı tarihler için işçileri ayrı ayrı seçebilir.
Atama takvimini görür ve planı ustalık dalına veya işçiye göre filtreleyebilir.
İşçileri ve ustalık dallarını ekleyebilir ve düzenleyebilir; profiller ve görseller dahil.
İşçi giriş hesaplarını kurabilir.
Talepleri düzenleyebilir veya silebilir.
İş raporlarını ve müşteri incelemelerini görebilir.
İşçiler

Atanan iş günlerini ve iş detaylarını görmek için giriş yapabilir.
İşin devam edip edilmeyeceğini veya tamamlandığını kaydedebilir ve bir iş açıklaması sağlayabilir.
Tüm atanan iş günleri tamamlandı olarak işaretlendiğinde talep tamamlanması güncellenebilir.
Avantajlar
Tek kod tabanı ve az sayıda ana bileşen: Web uygulaması, API ve paylaşılan tipler birlikte yönetilir; bu, genellikle birçok ayrı servis ile başlatmaktan daha kolay işletilebilir bir yaklaşımdır.
Üç rol için açık iş akışı: Müşteri talepleri, idari planlama ve işçi raporlaması; her biri için ayrılmış bir arayüze sahiptir.
Önemli planlama çakışmaları veritabanı tarafından engellenir: Bu, yalnızca bir takvim ekranına güvenmekten daha güvenilir bir yaklaşımdır.
Halka açık müsaitlik gizlilik dostudur: Müşteriler kapasiteyi görür, işçi adlarını veya kimliklerini değil.
Girdi doğrulaması ve ortak durum tanımları zaten mevcut: Bunlar, hatalı isteklerin yakalanmasına ve API ile web uygulaması arasındaki uyumsuzlukların azaltılmasına yardımcı olur.
Misafir talepleri sürtünmeyi azaltır: Bir müşteri, hesap oluşturmadan önce bir talep gönderebilir.
Dezavantajlar ve Sınırlamalar
Planlama güne dayalıdır: Mevcut model, bir işçinin tam bir tarih için rezerve edildiğini varsayar. Saatleri, vardiyaları, yol süresini veya günün yarısına yayılan müsaitliği temsil etmez.
Müsaitlik temel bir kapasite tahminidir: İş gücünün açık, sınırlı veya dolu olduğunu iletir, ancak tam bir planlama veya talep tahmini sistemi değildir.
İşçi başına bir ustalık dalı: Veritabanı şu anda her işçiyi tek bir uzmanlıkla ilişkilendirir. Birden fazla becerisi olan işçiler için daha zengin bir modele ihtiyaç duyulur.
Bazı API alanları güvenli şekilde değiştirmek için daha zordur: Mimari dokümanı katmanlı bir tasarım tasvir etse de, mevcut API'nin bazı kısımları yönlendirmeyi, veritabanı erişimini ve iş kurallarını büyük dosyalarda bir arada tutar.
Yerel düşüş noktası geçicidir: Bellek içi örnek veriler API yeniden başlatıldığında kaybolur ve kalıcı bir veritabanıymış gibi algılanmamalıdır.
Test ve operasyonel rehberlik güçlendirilebilir: Paket betikleri bir test komutu belirtmez ve README'nin uç nokta listesi "İlk" olarak etiketlenmiştir; oysa uygulama ek müşteri, işçi ve yönetişim özelliklerine sahiptir.
Kimlik doğrulama sürekli dikkat gerektirir: Tarayıcı jetonları yerel depolamada saklanır; bu da bir sayfada çapraz-site komut dosyası (XSS) açığı varsa jetonları ortaya çıkarabilir. Üretim gizli ayarları gereklidir, ancak yerel geliştirme için kullanılan varsayılanlar gerçek dağıtımlarda açıkça dışarıda tutulmalıdır.
Talepleri silmek tarihi silebilir: Operasyonel sistemler için, iptal veya arşivleme, bir talebi ve ilgili kayıtları kalıcı olarak silmekten genellikle daha faydalıdır.
Öneriler, Uygulamalı Sırayla
Önce kritik otomatik testlerin küçük bir kümesini ekleyin. Çift rezervasyon engelleme, pasif veya yanlış ustalık dalındaki işçiler, talep durum değişiklikleri, müşteri veri sahipliği ve tüm iş raporları tamamlandığında tamamlanma gibi konulara odaklanın.
Dokümantasyonu çalışan uygulama ile eşleştirin. API listesini ve mimari notları güncel tutun; böylece bir bakımcı neyin uygulandığını hızlıca anlayabilir.
En büyük API rota dosyalarını özelliklere göre bölün. İş kurallarını ve veritabanı işlemlerini, başka yerlerde zaten kullanılan daha basit kalıpları takip ederek hizmet ve veri deposu (repository) işlevlerine taşıyın. Bu, düzeltmelerin izole edilmesini kolaylaştıracaktır.
Düşüş verilerini açıkça yalnızca geliştirme amaçlı olarak koruyun. Geçici olduğunu dokümante edin ve kullanıcıların bunu kalıcı depolama sanmamasını sağlayın.
Üretim kimlik doğrulamasını ve istek korumasını güçlendirin. Gizli anahtarları zorunlu kılın, dağıtılmış ortamlarda geliştirme kimlik bilgisi varsayılanlarından kaçının, güvenli HttpOnly çerezleri düşünün ve uygun giriş ile istek hız sınırlamaları ekleyin.
Operasyonel kayıtları silmek yerine iptal veya arşivlemeyi tercih edin. Bu, destek ve raporlama için faydalı bir tarihin korunmasına yardımcı olur.
İş gereksinimi olmadıkça planlama karmaşıklığını daha da artırmayın. Eğer işler saatlik veya vardiya bazlı atamalar gerektiriyorsa, bu kuralları günlük bir takvime sığdırmaya çalışmak yerine veri modelini bilinçli olarak genişletin.
Kısacası, uygulama talep toplama ve manuel iş gücü planlaması için pratik bir başlangıç noktasıdır. Çekirdek tasarımı anlaşılabilir; en değerli sonraki adımlar, daha fazla özellik eklemeden önce testleri, dokümantasyonu ve API sorumluluklarının ayrıştırılmasını iyileştirmektir.