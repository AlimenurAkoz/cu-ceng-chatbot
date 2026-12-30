# CENG Asistan

CENG Asistan, Sivas Cumhuriyet Üniversitesi Bilgisayar Mühendisliği bölümüne yeni gelen öğrencilerin sorularını resmî kaynaklara dayanarak cevaplayan bir sohbet asistanıdır. Bu doküman projenin nasıl geliştirildiğini anlatır ve projeyi sıfırdan, adım adım kurmanızı sağlar.

Dokümanın sonunda elinizde şunlar olacak:

* Bölüm sitesini, OBS Bologna Bilgi Paketi'ni, ders programını, yönetmeliği, akademik takvimi, AVESİS'i ve Yabancı Diller Yüksekokulu sitesini tek komutla tarayıp indeksleyen bir **crawler**
* Soruya en uygun belge parçalarını bulan ve yerel bir dil modeline yalnızca bu parçalara dayanarak cevap yazdıran bir **RAG** sistemi
* Modelin zorlandığı sorularda kesin bilgiyi süzen ya da cevabı doğrudan yazan **kod kuralları**
* Bunları sunan bir **Express API**'si
* Geçmiş sohbetleri saklayan, kaynakları gösteren bir **Angular sohbet arayüzü**

Her şey kendi bilgisayarınızda çalışır. Bulut tabanlı bir dil modeli kullanılmaz ve hiçbir veri dışarı gönderilmez.

### Dokümantasyon İçeriği

1. [Giriş](giris.md): Gereksinimler, sistemin parçaları ve akışları, hazır kodu çalıştırma

#### Geliştirme Süreci

2. [Kurulum](gelistirme-sureci/kurulum.md): Ollama ve modeller, PostgreSQL + pgvector, TypeScript backend iskeleti
3. [Belge İndeksleme](gelistirme-sureci/belge-indeksleme.md): PDF'ten parçalara, parçalardan vektörlere; terminalden soru sorma ve Express API
4. [Sohbet Arayüzü](gelistirme-sureci/sohbet-arayuzu.md): Angular sohbet ekranı ve devam soruları
5. [Veri Toplama (Crawler)](gelistirme-sureci/veri-toplama-crawler.md): Bölüm sitesini tarayıp indeksleyen crawler
6. [Kaynakların Genişletilmesi](gelistirme-sureci/kaynaklarin-genisletmesi.md): Bologna Bilgi Paketi
7. [Yeni Kaynaklar](gelistirme-sureci/yeni-kaynaklar.md): Ders programı, yönetmelik, takvim, AVESİS, konum, hazırlık
8. [Arama ve Cevap Üretimi](gelistirme-sureci/arama-ve-cevap-uretimi.md): Hibrit arama, kodla yönlendirme, kapsam sınırı
9. [Arayüzün Yenilenmesi](gelistirme-sureci/arayuzun-yenilenmesi.md): Sohbet geçmişi, kenar çubuğu, kaynak kartçıkları

#### Değerlendirme

10. [Testler ve Değerlendirme](degerlendirme/testler-ve-degerlendirme.md): Test soruları ve beklenen sonuçlar
11. [Sonuç](degerlendirme/sonuc.md): Sistemin özeti, sınırlamalar ve gelecek çalışmalar

### RAG nedir, neden kullanıldı?

RAG (Retrieval-Augmented Generation), dil modelini yeniden eğitmeden (fine-tuning yapmadan) alana özgü belgelerle desteklemektir. Her soruda önce belgelerden en ilgili parçalar bulunur, sonra bu parçalar soruyla birlikte modele verilir ve modelden yalnızca bu parçalara dayanarak cevap yazması istenir.

Bu projede RAG'in seçilmesinin nedeni bilgilerin sık değişmesidir: ders programı her dönem, akademik takvim her yıl yenilenir. RAG'de bilgi değiştiğinde modeli yeniden eğitmek gerekmez, belgeleri yeniden taramak yeterlidir. Ayrıca her cevabın hangi kaynaktan geldiği gösterilebilir.

### Ön bilgi

Doküman şu konuları bildiğinizi varsayar. Her sayfada yeni bir kavram geçtiğinde kısaca açıklanır.

* TypeScript ve Node.js temelleri (modüller, `async/await`)
* Angular temelleri (bileşen, servis)
* Temel SQL
* Terminal ve Git kullanımı

### Bu doküman nasıl okunur?

Doküman hem projenin nasıl geliştirildiğini anlatır hem de projeyi sıfırdan kurmak isteyen birine yol gösterir. Sayfalar geliştirme sırasıyla dizilmiştir ve her sayfa bir öncekinin üzerine kurulur. Projeyi kendiniz kuracaksanız sayfaları sırayla izleyin.

Her geliştirme sayfası aynı düzende ilerler:

1. **Ne yapılıyor, neden:** Bu aşamada hangi sorunun çözüldüğü
2. **Adım adım:** Kurulacak paketler, oluşturulacak dosyalar, önemli kod parçaları ve komutlar. Dosyaların tam hâli depodaki bağlantılardadır
3. **Kontrol:** Adımın çalıştığını nasıl göreceğiniz. Bir sonraki sayfaya kontrolü geçtikten sonra geçin
4. **Kararlar ve sorunlar:** Seçeneklerin neden böyle seçildiği ve geliştirme sırasında karşılaşılan hatalar. Aynı hatayı alırsanız çözümü burada bulursunuz

Komutların hangi klasörde çalıştırılacağı her komutun üstünde yazar: proje kökü, `backend/` ya da `frontend/`. Komutlar Windows PowerShell için yazılmıştır.

### Projenin son hâli

Bütün sayfaları bitirdiğinizde proje klasörü şöyle görünecek:

```
cu-ceng-chatbot/
├── docker-compose.yml          PostgreSQL + pgvector
├── .env                        Veritabanı oluşturma bilgileri (Git'e girmez)
├── data/                       (Git'e girmez)
│   ├── raw/                    Yönetmelik PDF'i
│   └── crawled/                Taranan metinler ve kodun okuduğu JSON dosyaları
├── backend/
│   ├── .env                    Uygulama ayarları (Git'e girmez)
│   └── src/
│       ├── config.ts           Ortam değişkenleri
│       ├── server.ts           Express API
│       ├── db/                 Bağlantı havuzu
│       ├── ingest/             PDF okuma, parçalama, yönetmelik
│       ├── crawler/            Bütün kaynakların taranması ve indeksleme
│       ├── rag/                Arama, cevap üretimi ve kod kuralları
│       └── scripts/            crawl, ask komutları
├── frontend/
│   └── src/app/
│       ├── chat/               Sohbet ekranı, servis, sohbet geçmişi
│       └── sidebar/            Kenar çubuğu
└── docs/                       Bu doküman
```

### Hızlı başlangıç

Projeyi geliştirmek değil de hazır kodu yalnızca çalıştırmak istiyorsanız Giriş sayfasındaki gereksinimleri kurun ve aynı sayfanın sonundaki "Hazır Kodu Çalıştırma" adımlarını izleyin.

### Kullanım ilkeleriCENG Asistan, Sivas Cumhuriyet Üniversitesi Bilgisayar Mühendisliği bölümüne yeni gelen öğrencilerin sorularını resmî kaynaklara dayanarak cevaplayan bir sohbet asistanıdır. Bu doküman projenin nasıl geliştirildiğini anlatır ve projeyi sıfırdan, adım adım kurmanızı sağlar.

Dokümanın sonunda elinizde şunlar olacak:

* Bölüm sitesini, OBS Bologna Bilgi Paketi'ni, ders programını, yönetmeliği, akademik takvimi, AVESİS'i ve Yabancı Diller Yüksekokulu sitesini tek komutla tarayıp indeksleyen bir **crawler**
* Soruya en uygun belge parçalarını bulan ve yerel bir dil modeline yalnızca bu parçalara dayanarak cevap yazdıran bir **RAG** sistemi
* Modelin zorlandığı sorularda kesin bilgiyi süzen ya da cevabı doğrudan yazan **kod kuralları**
* Bunları sunan bir **Express API**'si
* Geçmiş sohbetleri saklayan, kaynakları gösteren bir **Angular sohbet arayüzü**

Her şey kendi bilgisayarınızda çalışır. Bulut tabanlı bir dil modeli kullanılmaz ve hiçbir veri dışarı gönderilmez.

### Dokümantasyon İçeriği

1. Giriş: Gereksinimler, sistemin parçaları ve akışları, hazır kodu çalıştırma

#### Geliştirme Süreci

2. Kurulum: Ollama ve modeller, PostgreSQL + pgvector, TypeScript backend iskeleti
3. Belge İndeksleme: PDF'ten parçalara, parçalardan vektörlere; terminalden soru sorma ve Express API
4. Sohbet Arayüzü: Angular sohbet ekranı ve devam soruları
5. Veri Toplama (Crawler): Bölüm sitesini tarayıp indeksleyen crawler
6. Kaynakların Genişletilmesi: Bologna Bilgi Paketi
7. Yeni Kaynaklar: Ders programı, yönetmelik, takvim, AVESİS, konum, hazırlık
8. Arama ve Cevap Üretimi: Hibrit arama, kodla yönlendirme, kapsam sınırı
9. Arayüzün Yenilenmesi: Sohbet geçmişi, kenar çubuğu, kaynak kartçıkları

#### Değerlendirme

10. Testler ve Değerlendirme: Test soruları ve beklenen sonuçlar
11. Sonuç: Sistemin özeti, sınırlamalar ve gelecek çalışmalar

### RAG nedir, neden kullanıldı?

RAG (Retrieval-Augmented Generation), dil modelini yeniden eğitmeden (fine-tuning yapmadan) alana özgü belgelerle desteklemektir. Her soruda önce belgelerden en ilgili parçalar bulunur, sonra bu parçalar soruyla birlikte modele verilir ve modelden yalnızca bu parçalara dayanarak cevap yazması istenir.

Bu projede RAG'in seçilmesinin nedeni bilgilerin sık değişmesidir: ders programı her dönem, akademik takvim her yıl yenilenir. RAG'de bilgi değiştiğinde modeli yeniden eğitmek gerekmez, belgeleri yeniden taramak yeterlidir. Ayrıca her cevabın hangi kaynaktan geldiği gösterilebilir.

### Ön bilgi

Doküman şu konuları bildiğinizi varsayar. Her sayfada yeni bir kavram geçtiğinde kısaca açıklanır.

* TypeScript ve Node.js temelleri (modüller, `async/await`)
* Angular temelleri (bileşen, servis)
* Temel SQL
* Terminal ve Git kullanımı

### Bu doküman nasıl okunur?

Doküman hem projenin nasıl geliştirildiğini anlatır hem de projeyi sıfırdan kurmak isteyen birine yol gösterir. Sayfalar geliştirme sırasıyla dizilmiştir ve her sayfa bir öncekinin üzerine kurulur. Projeyi kendiniz kuracaksanız sayfaları sırayla izleyin.

Her geliştirme sayfası aynı düzende ilerler:

1. **Ne yapılıyor, neden:** Bu aşamada hangi sorunun çözüldüğü
2. **Adım adım:** Kurulacak paketler, oluşturulacak dosyalar, önemli kod parçaları ve komutlar. Dosyaların tam hâli depodaki bağlantılardadır
3. **Kontrol:** Adımın çalıştığını nasıl göreceğiniz. Bir sonraki sayfaya kontrolü geçtikten sonra geçin
4. **Kararlar ve sorunlar:** Seçeneklerin neden böyle seçildiği ve geliştirme sırasında karşılaşılan hatalar. Aynı hatayı alırsanız çözümü burada bulursunuz

Komutların hangi klasörde çalıştırılacağı her komutun üstünde yazar: proje kökü, `backend/` ya da `frontend/`. Komutlar Windows PowerShell için yazılmıştır.

### Projenin son hâli

Bütün sayfaları bitirdiğinizde proje klasörü şöyle görünecek:

```
cu-ceng-chatbot/
├── docker-compose.yml          PostgreSQL + pgvector
├── .env                        Veritabanı oluşturma bilgileri (Git'e girmez)
├── data/                       (Git'e girmez)
│   ├── raw/                    Yönetmelik PDF'i
│   └── crawled/                Taranan metinler ve kodun okuduğu JSON dosyaları
├── backend/
│   ├── .env                    Uygulama ayarları (Git'e girmez)
│   └── src/
│       ├── config.ts           Ortam değişkenleri
│       ├── server.ts           Express API
│       ├── db/                 Bağlantı havuzu
│       ├── ingest/             PDF okuma, parçalama, yönetmelik
│       ├── crawler/            Bütün kaynakların taranması ve indeksleme
│       ├── rag/                Arama, cevap üretimi ve kod kuralları
│       └── scripts/            crawl, ask komutları
├── frontend/
│   └── src/app/
│       ├── chat/               Sohbet ekranı, servis, sohbet geçmişi
│       └── sidebar/            Kenar çubuğu
└── docs/                       Bu doküman
```

### Hızlı başlangıç

Projeyi geliştirmek değil de hazır kodu yalnızca çalıştırmak istiyorsanız Giriş sayfasındaki gereksinimleri kurun ve aynı sayfanın sonundaki "Hazır Kodu Çalıştırma" adımlarını izleyin.

### Kullanım ilkeleri

Crawler yalnızca herkese açık sayfaları okur. robots.txt kurallarına uyar, istekler arasında yarım saniye bekler ve kendini bir User-Agent ile tanıtır. Giriş gerektiren hiçbir sayfa kullanılmaz ve crawler hiçbir zaman bir kullanıcının şifresiyle çalıştırılmaz. AVESİS'ten yalnızca akademik bilgiler alınır.

Crawler yalnızca herkese açık sayfaları okur. robots.txt kurallarına uyar, istekler arasında yarım saniye bekler ve kendini bir User-Agent ile tanıtır. Giriş gerektiren hiçbir sayfa kullanılmaz ve crawler hiçbir zaman bir kullanıcının şifresiyle çalıştırılmaz. AVESİS'ten yalnızca akademik bilgiler alınır.
