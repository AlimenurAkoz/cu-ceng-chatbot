# 🗂️ Yeni Kaynaklar

Bu bölümde Bologna Bilgi Paketi'nden sonra eklenen kaynaklar kurulmaktadır. Bologna indekslendikten sonra yapılan testlerde öğrencilerin sık sorduğu bazı konuların cevabı hâlâ hiçbir kaynakta yoktu ya da model doğru belgeyi bulamıyordu: "Salı 10:00'da hangi ders var?", "Devamsızlık sınırı nedir?", "Final sınavları ne zaman?", "Yapay zekâ alanında çalışan hocalar kimler?", "BM215 nerede?", "Hazırlık zorunlu mu?" gibi.

Bu bölümün hedefleri:

1. Haftalık ders programını, yönetmeliği, akademik takvimi ve öğretim elemanlarının akademik bilgilerini resmî kaynaklardan otomatik olarak çekmek
2. Öğretim elemanı bilgilerini tek bir hoca kartında birleştirmek
3. Fakülte, bölüm ve derslik konumlarını eklemek
4. Bölüm sitesinden gelen bazı belgeleri modelin daha kolay okuyacağı biçime getirmek

Bütün yeni kaynaklar `npm run crawl` komutuna eklenir. Her kaynak için önceki bölümlerdeki kurallar geçerlidir: yalnızca herkese açık sayfalar okunur, robots.txt kontrol edilir, istekler arasında yarım saniye beklenir ve bir User-Agent gönderilir.

### Bu Bölümde Oluşturulacak Dosyalar

Bu bölümün sonunda `crawl.ts` dosyasını depodaki son hâliyle değiştireceksiniz. Son hâl, kodun okuyacağı JSON dosyalarının yollarını ve tiplerini `rag/` klasöründeki bazı dosyalardan aldığı için o dosyaları da bu bölümde oluşturmanız gerekir. Bunların görevleri Arama ve Cevap Üretimi bölümünde anlatılıyor.

| Dosya                                                                                                                                                                                                                                                                                                                                                                                                                          | Görevi                                                                              | Bölüm                  |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------- | ---------------------- |
| [`fetchSchedule.ts`](https://github.com/AlimenurAkoz/cu-ceng-chatbot/blob/main/backend/src/crawler/fetchSchedule.ts)                                                                                                                                                                                                                                                                                                           | Ders programı PDF'inin ayrıştırılması                                               | Haftalık Ders Programı |
| [`regulation.ts`](https://github.com/AlimenurAkoz/cu-ceng-chatbot/blob/main/backend/src/ingest/regulation.ts)                                                                                                                                                                                                                                                                                                                  | Yönetmeliğin madde madde bölünmesi                                                  | Yönetmelik             |
| [`fetchCalendar.ts`](https://github.com/AlimenurAkoz/cu-ceng-chatbot/blob/main/backend/src/crawler/fetchCalendar.ts)                                                                                                                                                                                                                                                                                                           | Akademik takvim                                                                     | Akademik Takvim        |
| [`fetchAvesis.ts`](https://github.com/AlimenurAkoz/cu-ceng-chatbot/blob/main/backend/src/crawler/fetchAvesis.ts)                                                                                                                                                                                                                                                                                                               | AVESİS profilleri, alanlar, yayın listeleri, alan listesi belgesi                   | AVESİS                 |
| [`staffCards.ts`](https://github.com/AlimenurAkoz/cu-ceng-chatbot/blob/main/backend/src/crawler/staffCards.ts)                                                                                                                                                                                                                                                                                                                 | Hoca kartları                                                                       | AVESİS                 |
| [`locations.ts`](https://github.com/AlimenurAkoz/cu-ceng-chatbot/blob/main/backend/src/crawler/locations.ts)                                                                                                                                                                                                                                                                                                                   | Konum belgeleri, derslik ve ofis adları                                             | Konum                  |
| [`fetchYdy.ts`](https://github.com/AlimenurAkoz/cu-ceng-chatbot/blob/main/backend/src/crawler/fetchYdy.ts)                                                                                                                                                                                                                                                                                                                     | Yabancı Diller Yüksekokulu tanıtım sayfası                                          | Hazırlık               |
| [`topics.ts`](https://github.com/AlimenurAkoz/cu-ceng-chatbot/blob/main/backend/src/rag/topics.ts), [`jsonFile.ts`](https://github.com/AlimenurAkoz/cu-ceng-chatbot/blob/main/backend/src/rag/jsonFile.ts)                                                                                                                                                                                                                     | Ortak konu sözlüğü ve JSON okuyucu (`locations.ts` de `fold` fonksiyonunu kullanır) | Arama ve Cevap Üretimi |
| [`schedule.ts`](https://github.com/AlimenurAkoz/cu-ceng-chatbot/blob/main/backend/src/rag/schedule.ts), [`areas.ts`](https://github.com/AlimenurAkoz/cu-ceng-chatbot/blob/main/backend/src/rag/areas.ts), [`courses.ts`](https://github.com/AlimenurAkoz/cu-ceng-chatbot/blob/main/backend/src/rag/courses.ts), [`publications.ts`](https://github.com/AlimenurAkoz/cu-ceng-chatbot/blob/main/backend/src/rag/publications.ts) | JSON dosyalarının yolları ve kodla yönlendirme                                      | Arama ve Cevap Üretimi |
| [`crawl.ts`](https://github.com/AlimenurAkoz/cu-ceng-chatbot/blob/main/backend/src/scripts/crawl.ts)                                                                                                                                                                                                                                                                                                                           | Bütün kaynakları tarayan son hâl                                                    | Taramanın Son Hâli     |

`fetchSite.ts` ve `fetchBologna.ts` dosyalarını önceki bölümlerde depodaki son hâlleriyle oluşturduğunuz için değiştirmeniz gerekmez.

### Haftalık Ders Programı

Bölüm sitesinin "Haftalık Ders Programı" sayfasında dönemin ders programına giden bir PDF bağlantısı var. Crawler bu bağlantıyı sayfanın dosya listesinden buluyor ve PDF'i indiriyor.

İlk denenen PDF sadece görüntüden oluşuyordu, yani içinden metin çıkarılamıyordu. Bölüm sitesinde metin içeren güncel sürüm (`2026-2027_GUZ_v3.pdf`) yayımlanınca o kullanıldı.

#### 1. PDF'i metne çevirin ve tabloları tanıyın

PDF `pdf-parse` ile metne çevriliyor. Her tablo başlık satırından (`Kod Ders Adı Ders Sorumlusu ...`) tanınıyor. Bir tablonun hangi sınıfa ait olduğu, içindeki ders kodlarının ilk rakamının çoğunluğundan bulunuyor (BİL201 → 2. sınıf). Bir sınıfın ilk tablosu I. öğretim, sonraki tablosu II. öğretim kabul ediliyor.

#### 2. Ders adlarını düzeltin

PDF'te ders adları büyük harfle yazılmış ("VERİ YAPILARI"). Ders adları, Bologna'daki düzgün yazımlarıyla ders koduna göre değiştiriliyor.

#### 3. Belgeleri ve veri dosyasını üretin

| Çıktı                             | Sayı          | İçerik                                                                         |
| --------------------------------- | ------------- | ------------------------------------------------------------------------------ |
| Ders belgesi                      | 35            | Dersin kodu, adı, öğretim elemanı, sınıfı, öğretim türü, gün, saat ve dersliği |
| Gün belgesi                       | 5             | Pazartesi-Cuma, o gün yapılan bütün dersler                                    |
| `data/crawled/ders-programi.json` | 56 ders saati | Kodun kullandığı yapılandırılmış veri (bkz. Arama ve Cevap Üretimi)            |

Böylece dersi veren öğretim elemanı bilgisi, eski olduğu görülen Bologna yerine dönemin ders programından alınıyor.

### Yönetmeliğin Madde Madde İndekslenmesi

Eğitim-Öğretim ve Sınav Yönetmeliği Belge İndeksleme aşamasından beri sayfa sayfa, 1500 karakterlik parçalar hâlinde indeksliydi. Bir parçada birden fazla madde bulunduğu için devamsızlık ve CC gibi sorularda doğru madde bulunamıyordu.

Yönetmelik artık maddelerine bölünüyor ve her madde başlığıyla ayrı bir belge oluyor:

```
Eğitim-Öğretim ve Sınav Yönetmeliği - Madde 32: Devam zorunluluğu ve ders tekrarı
```

* `MADDE 32-` gibi satırlar yeni maddenin başı sayılıyor. PDF'te madde başlığı bir önceki maddenin son satırı gibi göründüğü için kısa ve noktalama ile bitmeyen son satır yeni maddeye taşınıyor.
* Sayfa üst ve alt bilgileri (tarih, adres, sayfa numarası) ile "BİRİNCİ BÖLÜM" gibi bölüm satırları temizleniyor.
* Kaynak bağlantısı Resmî Gazete'deki yayına veriliyor (`.../20260201-4.htm#madde-32`).

Sonuçta 59 madde belgesi üretilir. Yönetmelik PDF'ini [Resmî Gazete](https://www.resmigazete.gov.tr/eskiler/2026/02/20260201-4.htm) sayfasından PDF olarak kaydedip `data/raw/exam-regulations.pdf` adıyla koyun. PDF artık `npm run ingest` ile değil, `npm run crawl` içinde okunur. Bu yüzden `scripts/ingest.ts` dosyasındaki dosya süzme satırına şu koşulu ekleyin:

```ts
(f) => SUPPORTED.includes(extname(f).toLowerCase()) && f !== "exam-regulations.pdf",
```

> **Not:** `data/` klasörü Git'e eklenmediği için projeyi yeni bir bilgisayarda kuran kişinin yönetmelik PDF'ini `data/raw/` klasörüne koyması gerekiyor.

### Akademik Takvim

Üniversitenin akademik takvim sayfası (`https://www.cumhuriyet.edu.tr/akademik-takvim`) HTML olarak geliyor. Sayfada her birim açılır bir bölüm ve öğretim yılı (2026-2027) sayfada yazıyor. İki birim alındı:

| Birim                      | Neden                                                                                                                |
| -------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Mühendislik Fakültesi      | Bölüm derslerinin takvimi                                                                                            |
| Yabancı Diller Yüksekokulu | Hazırlık öğrencilerinin takvimi. Belgeye "bölüm dersleri için Mühendislik Fakültesi takvimi geçerlidir" notu eklendi |

Her birim ve dönem için bir belge oluşturuldu (toplam 4 belge). Tarih aralıkları okunabilir biçime çevrildi. "Derslere Başlama" gibi hangi öğrenciler için geçerli olduğu belirsiz satırlara açıklama eklendi.

### AVESİS ve Hoca Kartları

Öğretim elemanlarının araştırma alanları ve yayınları üniversitenin akademik bilgi sistemi AVESİS'te (`avesis.cumhuriyet.edu.tr`) yayımlanıyor. Önce robots.txt dosyasını inceleyin:

```powershell
(Invoke-WebRequest -Uri https://avesis.cumhuriyet.edu.tr/robots.txt -UseBasicParsing).Content
```

Profil ve yayın listesi sayfaları serbest. İndirme (`/indir`, `/download`), dergi (`/journal/`), yayın grafikleri ve atıf sayfaları yasak, bunlar hiç açılmıyor. Tek tek yayın sayfalarına da gidilmiyor.

Sadece herkese açık akademik bilgiler alındı: birim, araştırma alanları (AVESİS, WoS, Scopus), yayın, atıf, h-indeks, proje ve tez danışmanlığı sayıları. Biyografi gibi kişisel bilgiler alınmadı.

#### HTTP 500 hatası

İlk çalıştırmada 14 profilin hepsi HTTP 500 hatası verdi. Aynı sayfalar PowerShell ile sorunsuz iniyordu. Fark, isteklerin başlıklarındaydı: Node.js'in `fetch` fonksiyonu kendiliğinden `Accept-Language: *` başlığı gönderiyor ve AVESİS sunucusu bu değerde hata veriyor. İsteğe `Accept` ve `Accept-Language: tr-TR` başlıkları eklenince sorun çözüldü.

#### Hoca kartı

Bir öğretim elemanıyla ilgili bilgiler üç farklı kaynakta dağınık duruyordu. Model bu parçaları birleştirmekte zorlandığı için her öğretim elemanı için hepsini içeren tek bir belge oluşturuldu:

| Bilgi                                                         | Kaynak        |
| ------------------------------------------------------------- | ------------- |
| Unvan, e-posta, telefon, ofis (oda ve kat)                    | Bölüm sitesi  |
| Araştırma alanları, yayın ve atıf sayıları, en yeni üç yayın  | AVESİS        |
| Bu dönem verdiği dersler (gün, saat, sınıf, öğretim, derslik) | Ders programı |

Ders programındaki adlar bölüm sitesindekilerden farklı yazılabiliyor ("A. Gürkan Yüksek" / "Ahmet Gürkan YÜKSEK"). Bu yüzden eşleştirme soyadına ve ilk adın baş harfine göre yapılıyor. Aynı soyadlı farklı kişilerin karışmadığı test edildi ("Sibel Arslan" ile "Halil Arslan").

Ayrıca bütün hocaların alanlarını tek listede veren bir **alan listesi** belgesi ve kodun kullandığı `data/crawled/hoca-alanlari.json` dosyası üretiliyor.

#### Yayın listeleri

Her hocanın yayın listesi sayfası (`/kullaniciadi/yayinlar`) da okunuyor. Sayfadaki her açılır bölüm bir yayın türü (Makaleler, Bildiriler, Kitaplar vb.). Her yayın için başlık, yazarlar, dergi ya da toplantı adı, yıl ve AVESİS bağlantısı `data/crawled/hoca-yayinlari.json` dosyasına yazılıyor. Son taramada 14 hoca için 601 yayın var.

Yayın listeleri uzun olduğu için (bir hocada 109 yayın) veritabanına belge olarak eklenmedi. Yayın sorularının cevabını kod yazıyor (bkz. Arama ve Cevap Üretimi).

AVESİS bazı metinleri iki kez HTML kodluyor. cheerio bir katını çözüyor, ama dergi adlarında `SCI &amp; TECH` gibi kalıntılar kalıyordu. Metin temizleme fonksiyonu kalan katı da çözüyor.

### Bölüm Sitesindeki İyileştirmeler

Testlerde bölüm sitesinden gelen bazı belgelerin modeli yanılttığı görüldü. Bu belgelerin metne çevrilme biçimi değiştirildi.

| İyileştirme                                                                                              | Neden                                                                 |
| -------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Akademik personel bilgileri etiketli yazıldı (E-posta, Telefon, Ofis (oda), AVESİS profili, Son öğrenim) | Model hangi bilginin ne olduğunu karıştırıyordu                       |
| Danışman listesinde güncel unvanlar ve "Microsoft Teams ekip kodu" etiketi                               | Danışman sayfasındaki unvanlar eskiydi, kodların ne olduğu belirsizdi |
| Ön şartlı dersler okunabilir cümlelere çevrildi, eski ders kodları için not eklendi                      | Tablo hâli yanlış okunuyordu                                          |
| "Emeği Geçenler" başlığına "(önceki personel; artık bu görevde değil)" notu                              | Bölüm sekreteri sorulduğunda eski personel de sayılıyordu             |
| Ayrı, numaralı 14 kişilik "Tüm Akademik Kadro Listesi" belgesi                                           | "Bölümde hangi hocalar var?" sorusunda liste eksik geliyordu          |

### Fakülte ve Bölüm Konumu

Öğrencinin "BM215 nerede?", "Bilgisayar 3 dersliği hangi katta?" gibi sorularına cevap verebilmek için konum bilgileri arandı.

Mühendislik Fakültesi sitesinin robots.txt dosyası her şeye izin veriyor. Site haritasında konumla ilgili tek uygun sayfa "Bilgisayar Laboratuvarlarımız" sayfasıydı. Bu sayfaya göre Lab-1 B binasında 204 numaralı odada, Lab-2 ve Lab-3 A binasında. Bilgiler resim içinde olduğu için crawler okuyamıyor. Bölümün kendi dersliklerinin, laboratuvarlarının ve ofislerinin katları ise hiçbir resmî sayfada yok.

| Seçenek                                                                        | Artı                                                                    | Eksi                                             |
| ------------------------------------------------------------------------------ | ----------------------------------------------------------------------- | ------------------------------------------------ |
| A. Sadece resmî sayfa                                                          | Tamamen kaynaklı                                                        | Bölüm derslikleri ve hoca odaları cevapsız kalır |
| B. Resmî sayfa + bölümden alınan bilgilerle elle yazılmış, ayrı işaretli belge | Bütün konum soruları cevaplanır, hangi bilginin resmî olduğu belli olur | Bilgi değişirse elle güncellenmeli               |

B seçildi ve `crawler/locations.ts` dosyasında iki belge yazıldı:

* **Fakülte Lab. belgesi:** Ders programındaki "Fakülte Lab." B binası 204 numaralı odadaki Bilgisayar Lab-1 (2. kat). Kaynağı fakültenin laboratuvar sayfası. Bu eşleşme bölümden doğrulandı. A binasındaki laboratuvarlar bölüm tarafından kullanılmadığı için alınmadı.
* **Bölüm konum belgesi:** Bölüm B blokta. 1. katta Bilgisayar Lab., Network Sistemleri Lab. ve Gömülü Sistemler Lab., 2. katta ofisler ve Fakülte Lab., 3. katta Bilgisayar 1-4 derslikleri var. Oda numarasında BM'den sonraki ilk rakam kat numarası. Belgede öğretim elemanlarının ofis listesi de var. Belgenin sonunda bu bilgilerin bölümden alındığı ve resmî bir sayfada yayımlanmadığı yazıyor.

Ders programındaki derslik adları da konumla birlikte yazılıyor. PDF'teki yazım hataları ("Netrwork", "Netwrok", "Bilgisyar 3", "Bilgisayar. Lab.") düzenli ifadelerle yakalanıyor:

```
Bilgisyar 3   →  Bilgisayar 3 dersliği (B blok, 3. kat)
BM215         →  BM215 (B blok, 2. kat)
```

İki yer yazan derslerde ("Bilgisayar 1 - Gömülü Sist. Lab.") iki konum da yazılıyor ve dersin iki mekânda birlikte yapıldığı belirtiliyor.

### Hazırlık Sınıfı

"Hazırlık sınıfı zorunlu mu?" sorusunda belgelerde sadece genel bir kural vardı ("zorunlu hazırlığı olan bölümlerde..."). Bilgisayar Mühendisliği'nin durumunu söyleyen bir kaynak yoktu.

Yabancı Diller Yüksekokulu'nun sitesi arandı. İlk denenen `ydyo.cumhuriyet.edu.tr` adresi çözülemedi, doğru adres (`ydy.cumhuriyet.edu.tr`) üniversitenin ana sayfasından bulundu. robots.txt her şeye izin veriyor. Site haritasındaki adresler incelendi:

| Sayfa                       | Durum                                                                                                                            |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| İngilizce Hazırlık Programı | Boş                                                                                                                              |
| Öğrenci dağılımı tablosu    | Boş                                                                                                                              |
| Öğrenci el kitabı           | 2024-2025 yılına ait                                                                                                             |
| Genel Tanıtım               | Mühendislik Fakültesinde Nanoteknoloji Mühendisliği için zorunlu, diğer bütün bölümler için isteğe bağlı hazırlık olduğu yazıyor |

Genel Tanıtım sayfası taramaya eklendi (tek GET isteği). Kod belgenin başına şu özet cümleyi ekliyor:

```
Bu sayfaya göre Bilgisayar Mühendisliği (Mühendislik Fakültesi) için isteğe bağlı yabancı dil
hazırlık sınıfı vardır: öğrenci isterse hazırlık okuyabilir, ama hazırlık zorunlu değildir.
```

Bu cümle sadece sayfada ilgili ifade gerçekten geçiyorsa ekleniyor. Sayfa değişirse kendiliğinden düşüyor. İlk sürümde cümle "isteğe bağlıdır, zorunlu değildir" şeklindeydi ve model "Hazırlık var mı?" sorusuna "Hayır" dedi. Cümle "vardır... zorunlu değildir" şeklinde yeniden yazılınca doğru cevap alındı.

### Taramanın Son Hâli

Yukarıdaki dosyaları oluşturduktan sonra `src/scripts/crawl.ts` dosyasını depodaki son hâliyle değiştirin: [`backend/src/scripts/crawl.ts`](https://github.com/AlimenurAkoz/cu-ceng-chatbot/blob/main/backend/src/scripts/crawl.ts). Son hâl, önceki bölümdeki betiğe göre şunları ekler:

| Ekleme                                       | Açıklama                                                                                                            |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Ders programı                                | Bölüm sitesinin ders programı sayfasındaki PDF bağlantısı bulunur, ders adları Bologna'daki yazımlarla eşleştirilir |
| Yönetmelik                                   | `data/raw/exam-regulations.pdf` madde madde okunur                                                                  |
| Takvim, YDY, AVESİS                          | Her biri ayrı `try/catch` içinde; biri hata verirse diğerleri devam eder                                            |
| Hoca kartları, alan listesi, konum belgeleri | Önceki kaynakların verileri birleştirilerek üretilir                                                                |
| JSON dosyaları                               | `ders-programi.json`, `hoca-alanlari.json`, `hoca-yayinlari.json`, `dersler.json`                                   |
| Eski kayıtların silinmesi                    | Ders programı, AVESİS ve takvimin eski kayıtları yalnızca yeni verisi okunduysa silinir                             |

Önce tip kontrolünü yapın, sonra bütün kaynakları deneme modunda kontrol edip indeksleyin (`backend/` klasöründe):

```powershell
npm run typecheck
npm run crawl -- --dry
npm run crawl
```

Tarama birkaç dakika sürer. Çıktının sonunda "Hatalar:" satırı olmamalı.

Belge sayısını veritabanında kontrol edin:

```powershell
docker exec -it cu_ceng_postgres psql -U cuceng -d cu_ceng_chatbot -c "SELECT count(DISTINCT metadata->>'source') FROM chunks;"
```

| Kaynak                                             | Belge   |
| -------------------------------------------------- | ------- |
| Bölüm sitesi                                       | 21      |
| Tüm akademik kadro listesi                         | 1       |
| Bologna (8 yarıyıl planı, 68 ders, 21 genel sayfa) | 97      |
| Ders programı (35 ders, 5 gün)                     | 40      |
| Yönetmelik maddeleri                               | 59      |
| Akademik takvim                                    | 4       |
| Hoca kartları                                      | 14      |
| Alan listesi                                       | 1       |
| Konum belgeleri                                    | 2       |
| Yabancı Diller Yüksekokulu                         | 1       |
| **Toplam**                                         | **240** |

Belgelerin yanında `data/crawled/` klasörüne kodun doğrudan okuyacağı dört JSON dosyası yazılır:

| Dosya                 | İçerik                                                         |
| --------------------- | -------------------------------------------------------------- |
| `ders-programi.json`  | 56 ders saati                                                  |
| `hoca-alanlari.json`  | 14 hocanın araştırma alanları                                  |
| `dersler.json`        | 73 derslik katalog (kod, ad, yarıyıl, tür, AKTS, amaç, içerik) |
| `hoca-yayinlari.json` | 601 yayın                                                      |

Bir kaynak hata verirse diğerleri taranmaya devam ediyor ve hatalar sonda toplu olarak yazılıyor. Bir kaynağın yeni verisi okunamadıysa o kaynağın eski kayıtları silinmiyor.

### Verilen Kararlar

| Karar                       | Seçim                                               | Gerekçe                                                   |
| --------------------------- | --------------------------------------------------- | --------------------------------------------------------- |
| Dersi veren öğretim elemanı | Ders programından                                   | Bologna'daki bilgiler eskiydi                             |
| Yönetmelik                  | Madde madde belge, Resmî Gazete bağlantısı          | Doğru maddenin bulunabilmesi ve kaynağın gösterilebilmesi |
| Akademik takvim             | Mühendislik Fakültesi ve Yabancı Diller Yüksekokulu | Bölüm dersleri ve hazırlık öğrencileri                    |
| AVESİS                      | Sadece akademik bilgi, robots.txt'ye uyum           | Gizlilik ve site kuralları                                |
| Hoca bilgileri              | Tek bir hoca kartı                                  | Dağınık bilgileri model birleştiremiyordu                 |
| Yayınlar                    | Belge yerine JSON                                   | Uzun listeleri kod eksiksiz verebiliyor                   |
| Konum                       | Resmî sayfa + ayrı işaretli bölüm bilgisi           | Bütün konum soruları cevaplanır, resmî olan belli olur    |
| Hazırlık                    | YDY Genel Tanıtım sayfası + koşullu özet cümle      | Bölümün durumunu söyleyen tek resmî kaynak                |

### Karşılaşılan Sorunlar ve Çözümleri

| Sorun                                      | Neden                                                         | Çözüm                                           |
| ------------------------------------------ | ------------------------------------------------------------- | ----------------------------------------------- |
| Ders programı PDF'inden metin çıkmadı      | PDF sadece görüntüden oluşuyordu                              | Metin içeren güncel sürüm kullanıldı            |
| Devamsızlık ve CC sorularında yanlış madde | Bir parçada birden fazla madde vardı                          | Yönetmelik madde madde bölündü                  |
| AVESİS'te bütün profiller HTTP 500         | Node.js `fetch` kendiliğinden `Accept-Language: *` gönderiyor | `Accept-Language: tr-TR` başlığı eklendi        |
| AVESİS "Yayın" sayısı okunmuyordu          | Sayı başlığın yanındaki başka bir kutudaydı                   | Başlığın üst öğesinde arandı                    |
| Dergi adlarında `&amp;`                    | AVESİS metinleri iki kez kodluyor                             | Kalan kat da çözülüyor                          |
| Bölüm sekreteri sorusunda eski personel    | "Emeği Geçenler" başlığı ayırt edilmiyordu                    | Başlığa "önceki personel" notu                  |
| "Bölümde hangi hocalar var?" eksik liste   | Personel sayfası parçalara bölünüyordu                        | Ayrı, numaralı liste belgesi                    |
| Derslik adlarında yazım hataları           | PDF'teki yazımlar                                             | Düzenli ifadelerle düzeltiliyor                 |
| YDYO adresi çözülemedi                     | Site adı farklıydı                                            | Doğru adres `ydy.cumhuriyet.edu.tr`             |
| "Hazırlık var mı?" sorusuna "Hayır"        | "zorunlu değildir" ifadesi "yok" diye okundu                  | Özet cümle "vardır... zorunlu değildir" yapıldı |

### Öğrenilen Kavramlar

* **PDF tablolarının ayrıştırılması:** Metne çevrilmiş PDF'te tabloyu başlık satırından tanıyıp satırları alanlara bölmek.
* **Varlık eşleştirme (entity matching):** Farklı kaynaklarda farklı yazılan aynı kişiyi soyad ve baş harfle eşleştirmek.
* **HTTP başlıkları:** İstemcinin gönderdiği `Accept-Language` gibi başlıkların sunucunun cevabını değiştirebilmesi.
* **HTML varlıkları (entities):** `&amp;` gibi kodların çözülmesi ve iki kez kodlanmış metinler.
* **Yapılandırılmış veri:** Kodun süzeceği bilgilerin (ders saati, alan, yayın) metin yerine JSON olarak saklanması.
* **Kaynağın işaretlenmesi:** Resmî olmayan bilginin belgede açıkça belirtilmesi.

### Sonraki Bölüm

Bu bölümün sonunda indeksteki belge sayısı 240'a çıkar. Chatbot artık dönemin ders programını, yönetmelik maddelerini, akademik takvimi, öğretim elemanlarının alanlarını ve yayınlarını, derslik ve ofis konumlarını ve hazırlık durumunu biliyor. Ancak testlerde, bilgi indekste olduğu hâlde 4 milyar parametreli modelin bazı soru türlerinde hata yaptığı görüldü. Arama ve Cevap Üretimi bölümünde bu hatalar için aramayı ve cevap üretimini değiştireceksiniz.
