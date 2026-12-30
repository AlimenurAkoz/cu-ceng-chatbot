# 📚 Kaynakların Genişletmesi

Bu bölümde chatbot'un bilgi kaynakları bölüm sitesinin dışına genişletilmektedir. Bölüm sitesi staj ve bölümle ilgili soruları karşılıyor ama derslerin içeriği, seçmeli dersler, yurtlar, burslar ve öğrenci toplulukları gibi konularda bilgi içermiyor. Bu bilgilerin önemli bir kısmı üniversitenin OBS sistemindeki **Bologna Bilgi Paketi**'nde herkese açık olarak yayınlanıyor.

Bu bölümün hedefleri:

1. Yeni öğrencilerin sorabileceği konuları listelemek ve her biri için kaynak bulunup bulunmadığını belirlemek
2. Bologna Bilgi Paketi'nden ders planını, ders detaylarını ve öğrencileri ilgilendiren genel sayfaları otomatik olarak çekmek
3. Çekilen içeriği mevcut crawler ile aynı yapıda temiz metne çevirmek

### Kapsamın Belirlenmesi

Yeni öğrencilerin sorabileceği konular akademik kadro, dersler ve müfredat, konum ve kampüs, akademik süreçler, kariyer ve kampüs hayatı başlıkları altında toplandı. Her konu için mevcut indekste bilgi olup olmadığına ve herkese açık bir kaynağının bulunup bulunmadığına bakıldı.

| Durum                               | Konular                                                                                                                                                                                                                                                                                                                             |
| ----------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Mevcut indekste var                 | Bölüm hocaları, danışmanlar, bölüm iletişim bilgileri, devamsızlık, not sistemi ve AGNO, sınav kuralları, muafiyet, staj, Erasmus, çift anadal ve yandal                                                                                                                                                                            |
| Bologna Bilgi Paketi ile karşılanan | Ders içerikleri, ders kaynakları, seçmeli dersler, derslerin değerlendirme sistemi, ön koşullar, dersi veren öğretim elemanları, yatay geçiş, hazırlık ve yabancı dil, akademik danışmanlık, Farabi ve Mevlana, yurtlar, burslar, öğrenci toplulukları, sağlık ve engelli öğrenci hizmetleri, kütüphane, faydalı telefon numaraları |
| Ayrı kaynak gerektiren              | Akademik takvim, öğretim elemanlarının yayınları ve çalışma alanları (AVESİS), öğrenci sistemleri (OBS, LMS, e-posta, eduroam)                                                                                                                                                                                                      |
| Kapsam dışı                         | Geçme oranları ve geçmiş sınavlar (herkese açık kaynağı yok), mezunların gittiği yerler (kişisel veri), üst sınıflardan ipuçları (belgesi yok), kampüs içi yol tarifi (metinle güvenilir şekilde verilemez), alan bazlı yol haritası ve araştırma fırsatları (kaynaktan alınacak bilgi değil, tavsiye niteliğinde)                  |

Kapsam dışı bırakılan konuların ortak noktası, chatbot'un "sadece kaynaklara dayanarak cevap ver" ilkesiyle karşılanamamaları. Bu konularda cevap verebilmek için ya resmî bir kaynağın olması ya da modelin kendi bilgisini kullanması gerekiyordu.

### Bologna Bilgi Paketi'nin İncelenmesi

#### Girişsiz erişim

OBS'nin öğrenci ekranları giriş gerektiriyor. Crawler'ın bir öğrencinin şifresiyle giriş yapması hem güvenlik hem de yasal açıdan doğru olmadığı için bu ekranlar kullanılmadı. OBS'nin girişsiz açılan bölümü ise Bologna Bilgi Paketi:

```
https://obs.cumhuriyet.edu.tr/oibs/bologna/
```

Sayfanın gizli pencerede giriş istemeden açıldığı görüldü. Sitede robots.txt dosyası olup olmadığına bakıldı:

```powershell
(Invoke-WebRequest -Uri https://obs.cumhuriyet.edu.tr/robots.txt -UseBasicParsing).Content
```

Sunucu 404 döndürdü, yani site otomatik erişim için bir kısıtlama tanımlamamış. Yine de bölüm sitesindeki gibi sadece herkese açık sayfalar okundu, istekler arasında yarım saniye beklendi ve kim olduğunu belirten bir User-Agent gönderildi.

#### Sayfa adreslerinin bulunması

Sitenin menüsünde tıklanan sayfalar, adres çubuğu değişmeden ana sayfanın içine yükleniyor. Asıl adresleri bulmak için tarayıcının geliştirici araçlarında Ağ (Network) sekmesi açıldı, filtre kutusuna `aspx` yazıldı ve menüdeki sayfalara tıklanarak istek adresleri kopyalandı:

| Adres                                               | İçerik                                                           |
| --------------------------------------------------- | ---------------------------------------------------------------- |
| `progCourses.aspx?lang=tr&curSunit=123`             | Bilgisayar Mühendisliği'nin ders planı (`123` programın kimliği) |
| `progCourseDetails.aspx?curCourse={kimlik}&lang=tr` | Tek bir dersin bilgi paketi                                      |
| `progAcademicStaff.aspx?lang=tr&curSunit=123`       | Bölümün akademik personel listesi                                |
| `dynConPage.aspx?curPageId={kimlik}&lang=tr`        | Kampüs, yurt, burs gibi genel bilgi sayfaları                    |

Sayfaların kodla istek atıldığında da içerikle birlikte gelip gelmediği test edildi:

```powershell
Invoke-WebRequest -Uri 'https://obs.cumhuriyet.edu.tr/oibs/bologna/progCourses.aspx?lang=tr&curSunit=123' -UseBasicParsing -OutFile data\crawled\bologna-test\dersler.html
Select-String -Path data\crawled\bologna-test\dersler.html -Pattern 'Programlama|Matematik' -Encoding UTF8 | Select-Object -First 3
```

Ders adları ham HTML'in içinde bulundu. Yani bölüm sitesinin aksine burada oturum ya da JavaScript gerekmiyor. Site ASP.NET WebForms ile yapılmış ve her alanın sabit bir kimliği var. Örneğin dersin içeriği `dlDers_ICERIKLabel_0`, kaynakları `dlDers_KAYNAKLARLabel_0` kimlikli alanda duruyor. Bu durum alanların güvenilir şekilde ayıklanmasını kolaylaştırdı.

#### Genel sayfaların seçilmesi

Genel sayfaların kimlikleri, sitenin ana sayfasındaki menü bağlantılarından düzenli ifadeyle çıkarıldı:

```powershell
Invoke-WebRequest -Uri 'https://obs.cumhuriyet.edu.tr/oibs/bologna/index.aspx?lang=tr' -UseBasicParsing -OutFile data\crawled\bologna-test\index.html
Select-String -Path data\crawled\bologna-test\index.html -Pattern 'curPageId=(\d+)' -AllMatches -Encoding UTF8 | ForEach-Object { $_.Matches } | ForEach-Object { $_.Groups[1].Value } | Sort-Object -Unique
```

36 sayfa kimliği bulundu. Hangisinin gerçek içerik taşıdığını görmek için hepsi indirildi ve her birinin başlığı ile metin uzunluğu listelendi:

```powershell
$ids = @(100..109) + @(111..114) + @(300..317) + @(400..403)
foreach ($id in $ids) { $f = "data\crawled\bologna-test\p-$id.html"; try { Invoke-WebRequest -Uri "https://obs.cumhuriyet.edu.tr/oibs/bologna/dynConPage.aspx?curPageId=$id&lang=tr" -UseBasicParsing -OutFile $f } catch { "$id HATA"; continue }; $t = ((Get-Content $f -Raw -Encoding UTF8) -replace '(?s)<script.*?</script>',' ' -replace '(?s)<style.*?</style>',' ' -replace '<[^>]+>',' ' -replace '&nbsp;',' ' -replace '\s+',' ').Trim(); "{0} | {1,5} kar | {2}" -f $id, $t.Length, $t.Substring(0, [Math]::Min(140, $t.Length)); Start-Sleep -Milliseconds 500 }
```

| Karar             | Sayfalar                                                                                                                                                                                                                                                                                                                                                                                                             | Gerekçe                                                                                                                                                                                                         |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Alındı (23 sayfa) | İletişim, adres bilgileri, AKTS kataloğu, önceki öğrenmenin tanınması, akademik danışmanlık, uluslararasılaşma, bölüm Erasmus koordinatörleri, kampüs, yemek, sağlık, spor ve sosyal yaşam, öğrenci kulüpleri, faydalı telefonlar, yaşam masrafları, konaklama, finansal destek, engelli öğrenci hizmetleri, sigorta, değişim öğrencileri, dil dersleri, uluslararası programlar, öğrenci işleri, öğrenim hizmetleri | Öğrenciyi doğrudan ilgilendiren gerçek içerik var. Yemek ve finansal destek gibi bazı sayfalar kısa ve sadece bir bağlantı veriyor, ama chatbot'un en azından doğru adresi gösterebilmesi için bunlar da alındı |
| Alınmadı          | Bologna komisyonu, kurumsal AKTS koordinatörü, resim galerisi                                                                                                                                                                                                                                                                                                                                                        | Boş                                                                                                                                                                                                             |
| Alınmadı          | Yönetim, üniversite hakkında, akademik programlar, Bologna süreci, Erasmus beyannamesi, ulusal yeterlilikler                                                                                                                                                                                                                                                                                                         | Yeni öğrencinin sorularıyla ilgisiz                                                                                                                                                                             |
| Alınmadı          | Stajlar                                                                                                                                                                                                                                                                                                                                                                                                              | Bölümün staj sayfaları zaten indekste                                                                                                                                                                           |
| Alınmadı          | Akademik takvim                                                                                                                                                                                                                                                                                                                                                                                                      | İçerik yok, sadece üniversitenin akademik takvim sayfasına bağlantı veriyor                                                                                                                                     |
| Alınmadı          | Genel kayıt koşulları                                                                                                                                                                                                                                                                                                                                                                                                | İçerik güncel değil. Metinde 2018'de yerini YKS'ye bırakan YGS sınavından bahsediliyor                                                                                                                          |
| Alınmadı          | Şehir hakkında                                                                                                                                                                                                                                                                                                                                                                                                       | 72 bin karakterlik bu sayfa yaklaşık 60 parçaya bölünür ve birçok soruda aramayı tek başına domine ederdi. Bölümün kapsamının da dışında kalıyor                                                                |

#### Ders detaylarına erişim (postback)

Ders planı sayfasındaki derslere tıklandığında tarayıcı doğrudan bir adrese gitmiyor. ASP.NET'in **postback** yöntemiyle, sayfadaki gizli form alanları (`__VIEWSTATE` gibi) ve hangi butona basıldığı (`__EVENTTARGET`) sunucuya gönderiliyor. Sunucu da tarayıcıyı dersin detay sayfasına yönlendiriyor. Bu yüzden ders planı sayfasının HTML'inde ders kimlikleri (`curCourse`) bulunmuyor.

Crawler'ın tarayıcının yaptığını taklit edip edemeyeceği önce PowerShell ile denendi. Liste sayfası oturum çereziyle açıldı, gizli alanlar toplandı ve ilk dersin detay butonuna basılmış gibi form gönderildi:

```powershell
$url = 'https://obs.cumhuriyet.edu.tr/oibs/bologna/progCourses.aspx?lang=tr&curSunit=123'
$r = Invoke-WebRequest -Uri $url -UseBasicParsing -SessionVariable s
$h = @{}
[regex]::Matches($r.Content, '<input type="hidden" name="([^"]+)" id="[^"]*" value="([^"]*)"') | ForEach-Object { $h[$_.Groups[1].Value] = [System.Net.WebUtility]::HtmlDecode($_.Groups[2].Value) }
$h['__EVENTTARGET'] = 'grdBolognaDersler$ctl05$btnDersAyrinti'
$h['cmbYillar'] = '11291'
$p = Invoke-WebRequest -Uri $url -Method Post -Body $h -WebSession $s -UseBasicParsing
$p.BaseResponse.ResponseUri.AbsoluteUri
```

Sunucu isteği `progCourseDetails.aspx?curCourse=1898546&lang=tr` adresine yönlendirdi. Bu sonuç, crawler'ın her ders için aynı yöntemle detay sayfasının adresini alabileceğini gösterdi.

Ders kimliklerinin sıralı göründüğü fark edildi (BİL101 için 1898546, BİL103 için 1898547). Kimlikleri tahmin etmek daha az istekle sonuç verebilirdi ama sıralı olacaklarının bir garantisi yoktu. Bu yüzden her ders için postback kullanıldı. 73 ders için bu yöntem fazladan yaklaşık bir dakika sürüyor.

### Bologna Crawler'ı

#### 1. HTML ayrıştırma paketini kurun (`backend/` klasöründe)

```powershell
npm install cheerio
npm ls cheerio
```

Bölüm sitesinde veri JSON olarak geldiği için böyle bir pakete ihtiyaç olmamıştı. Bologna sayfaları ise yüz kilobaytı aşan, iç içe tablolardan oluşan HTML'ler. cheerio bu HTML'i jQuery'ye benzer seçicilerle okumayı sağlıyor. Örneğin dersin içeriği `$('#dlDers_ICERIKLabel_0').text()` ile alınabiliyor. Düzenli ifadeler kullanmak da mümkündü ama iç içe etiketler ve özel karakterler bu yöntemi kırılgan yapardı.

#### 2. Yeni dosyaları oluşturun

| Dosya                                                                                                                              | Görevi                                                                                                                                        |
| ---------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| [`src/crawler/bolognaSources.ts`](https://github.com/AlimenurAkoz/cu-ceng-chatbot/blob/main/backend/src/crawler/bolognaSources.ts) | Bologna'nın adresi, program kimliği (123) ve alınacak 21 genel sayfanın kimlikleri ile Türkçe başlıkları                                      |
| [`src/crawler/fetchBologna.ts`](https://github.com/AlimenurAkoz/cu-ceng-chatbot/blob/main/backend/src/crawler/fetchBologna.ts)     | Ders planının ayrıştırılması, postback ile ders kimliklerinin alınması, ders detaylarının ve genel sayfaların metne çevrilmesi, ders kataloğu |

Bölüm sitesi crawler'ındaki bekleme süresi, User-Agent, belge yapısı (`CrawledDoc`) ve indeksleme fonksiyonu olduğu gibi kullanılır. Depodaki `fetchBologna.ts` ayrıca bir ders kataloğu (`catalog`) döndürür; bu katalog Yeni Kaynaklar bölümünde JSON dosyasına yazılacak.

`fetchBologna.ts` üç tür belge üretir:

| Belge                                  | Sayı | İçerik                                                                                                                                                              |
| -------------------------------------- | ---- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Yarıyıl ders planı (`bologna:plan-N`)  | 8    | Yarıyıldaki dersler (kod, ad, zorunlu ya da seçmeli, T+U+L, AKTS), seçmeli ders grupları, gruptan kaç ders seçileceği, gruptaki dersler ve yarıyılın toplam AKTS'si |
| Ders bilgi paketi (`bologna:ders-KOD`) | 68   | Dersin dili, ön koşulları, amacı, içeriği, kaynakları, ders notları, değerlendirme ölçütleri, öğrenme çıktıları ve haftalık konuları                                |
| Genel sayfa (`bologna:sayfa-N`)        | 21   | Sayfanın metni. Başlıklar "Üniversite Geneli - Konaklama ve Yurtlar" şeklinde yazılıyor, böylece bölüme ait bilgilerden ayırt edilebiliyor                          |

Ders planı tek belge yerine her yarıyıl için ayrı bir belge olarak yazıldı. Her yarıyıl belgesi 1500 karakterin altında kalıyor ve tek parçaya sığıyor, böylece "5. yarıyılda hangi dersler var?" gibi bir soruda o yarıyılın bütün listesi tek parça halinde geliyor. Ders bilgi paketlerindeki AKTS iş yükü tablosu ve program çıktıları matrisi alınmadı. Bunlar öğrenci sorularına cevap vermeyen sayı tabloları ve aramaya gürültü katıyorlardı.

#### 3. Tarama betiğini güncelleyin

`src/scripts/crawl.ts` dosyasını, bölüm sitesinden sonra Bologna'yı da tarayacak şekilde değiştirin. Depodaki `crawl.ts` projenin son hâlidir; bu bölümde şu hâlini yazın:

```ts
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { crawlBologna } from "../crawler/fetchBologna.js";
import { crawlSite } from "../crawler/fetchSite.js";
import { indexDocument, removeSources } from "../crawler/indexer.js";
import { pool } from "../db/pool.js";

// Bölüm sitesine taşınan eski elle kaydedilmiş belgeler
const LEGACY_SOURCES = ["general-information.pdf", "internship-general.pdf", "internship-important.pdf"];

const OUT_DIR = path.resolve("..", "data", "crawled");
const dryRun = process.argv.includes("--dry");

try {
    console.log("Bölüm sitesi taranıyor...");
    const site = await crawlSite();
    console.log("Bologna Bilgi Paketi taranıyor (birkaç dakika sürebilir)...");
    const bologna = await crawlBologna();
    const errors = [...site.errors, ...bologna.errors];
    const docs = [...site.docs, ...bologna.docs];

    // Gözle kontrol için metinleri dosyaya da yaz
    await mkdir(OUT_DIR, { recursive: true });
    for (const doc of docs) {
        await writeFile(path.join(OUT_DIR, `${doc.source.replace(":", "_")}.md`), doc.text, "utf8");
    }

    if (bologna.skipped.length > 0) {
        console.log(`Bilgi paketi boş olduğu için atlanan dersler (${bologna.skipped.length}): ${bologna.skipped.join(", ")}`);
    }
    if (dryRun) {
        console.log(
            `Deneme modu: bölüm sitesinden ${site.docs.length}, Bologna'dan ${bologna.docs.length} belge dosyaya yazıldı, veritabanına dokunulmadı.`,
        );
    } else {
        const removed = await removeSources(LEGACY_SOURCES);
        console.log(`Eski kaynaklardan silinen parça: ${removed}`);

        const results: { belge: string; parça: number }[] = [];
        for (const doc of docs) {
            try {
                results.push({ belge: doc.title, parça: await indexDocument(doc) });
            } catch (err) {
                errors.push(`${doc.url}: ${err instanceof Error ? err.message : String(err)}`);
            }
        }
        console.table(results);
    }

    if (errors.length > 0) {
        console.error("Hatalar:\n" + errors.join("\n"));
        process.exitCode = 1;
    }
} finally {
    await pool.end();
}
```

Çıktı dosyalarının adı `ceng_bolum-genel.md` ve `bologna_ders-BİL101.md` şeklinde olur.

#### 4. Ayrıştırıcıları gerçek HTML ile kontrol edin

Sitenin HTML yapısı değişebileceği için ayrıştırıcıları gerçek sayfalarla denemek önemlidir. Geliştirme sırasında ders planı ve ders detay sayfalarının PowerShell ile indirilen HTML'leri kullanıldı. Ders planında 8 yarıyılın ve seçmeli grupların içindekiler dahil 73 dersin tamamı tanındı. BİL103 dersinin öğretim elemanı, kaynakları, değerlendirme yüzdeleri ve 14 haftalık konusu doğru şekilde çıkarıldı.

### Deneme Modunda Çalıştırma

Önceki çıktı dosyalarını silin ve taramayı deneme modunda çalıştırın (`backend/` klasöründe):

```powershell
Remove-Item ..\data\crawled\*.md
npm run typecheck
npm run crawl -- --dry
```

Tarama yaklaşık 170 istekten oluşur ve 2-3 dakika sürer. Sonuçları dosya sayılarıyla kontrol edin:

```powershell
(Get-ChildItem ..\data\crawled -Filter ceng_*.md).Count
(Get-ChildItem ..\data\crawled -Filter bologna_plan-*.md).Count
(Get-ChildItem ..\data\crawled -Filter bologna_ders-*.md).Count
(Get-ChildItem ..\data\crawled -Filter bologna_sayfa-*.md).Count
```

Metinlerde HTML artığı kalıp kalmadığını ve boş görünen dosyaları şöyle tarayın:

```powershell
Select-String -Path ..\data\crawled\bologna_*.md -Pattern '<[a-z/]|&[a-z]+;' -Encoding UTF8 | Select-Object -First 5
Get-ChildItem ..\data\crawled -Filter bologna_*.md | Sort-Object Length | Select-Object -First 5 Name, Length
```

Geliştirme sırasında bu kontrollerde dört sorun bulundu ve düzeltildi. Depodaki kod bu düzeltmeleri içerir.

#### Bilgi paketi boş dersler

Beş ders dosyası 121 ile 153 bayt arasındaydı ve sadece dersin adını ve AKTS'sini içeriyordu. Bu derslerin detay sayfaları tarayıcıda açıldığında bütün başlıkların altının boş olduğu görüldü. Yani sorun crawler'da değil, bilgi paketinin sisteme girilmemiş olmasındaydı.

Bu dersler için ayrı belge oluşturulmamasına karar verildi. Öğretim elemanı, amaç, içerik, kaynak, ders notu, değerlendirme ve haftalık konu alanlarının hepsi boşsa ders atlanıyor ve atlanan dersler terminalde listeleniyor. Dersin adı, yarıyılı ve AKTS'si yarıyıl ders planı belgesinde zaten yer alıyor. Boş belgeler indekse girseydi ders adını içeren sorularda en yakın sonuç olarak gelip asıl bilgiyi taşıyan parçaların yerini kaplayabilirdi.

#### Birleşik yazılan değerler

Kaynaklar, ders notları ve ders yardımcıları gibi alanlarda birden fazla değer sitede satır sonuyla (`<br>`) ayrılmıştı. Metne çevrilirken satır sonları kaybolduğu için değerler bitişik yazıldı, örneğin "Arş.Gör. Emre DelibaşArş.Gör. Abdulkadir Şeker". Satır sonları korunacak şekilde düzenleme yapıldı ve birden fazla değer içeren alanlar madde listesi olarak yazıldı.

#### Harita kalıntısı

İletişim sayfasındaki gömülü haritanın "Harita verileri ©2017", "Kullanım Şartları", "Harita" ve "Uydu" yazıları metne karışmıştı. Bu satırlar genel sayfa metinlerinden çıkarıldı.

#### Geçici bağlantı kesintisi

Bir çalıştırmada beklenen 99 belge yerine 98 belge geldi ve hata olarak sadece `terminated` yazdı. Bu mesaj Node.js'in `fetch` fonksiyonunda sunucunun bağlantıyı veri aktarımının ortasında kapattığı durumlarda görülüyor. Yaklaşık 170 isteklik bir taramada böyle geçici kesintiler olabileceği için her istek hata aldığında 3 saniye bekleyip bir kez daha deneniyor. İkinci deneme de başarısız olursa hata mesajında dersin kodu ya da sayfanın adı ve hatanın asıl nedeni yazılıyor.

#### Beklenen sonuç

Depodaki kodla deneme modu şu çıktıyla bitmeli:

```
Bilgi paketi boş olduğu için atlanan dersler (5): FOR301, FOR302, BİL312S, BİL423S, MTH406S
Deneme modu: bölüm sitesinden 22, Bologna'dan 97 belge dosyaya yazıldı, veritabanına dokunulmadı.
```

| Kontrol               | Sonuç                                                                                                                                                     |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Belge sayıları        | Bölüm sitesi 22, yarıyıl planı 8, ders 68, genel sayfa 21                                                                                                 |
| HTML artığı           | Yok                                                                                                                                                       |
| En küçük ders belgesi | 1,5 KB, boş ders kalmadı                                                                                                                                  |
| Örnek belgeler        | 5. yarıyıl planında seçmeli gruplar ve içindeki dersler, BİL101'de madde halinde kaynaklar ve yardımcılar, konaklama ve iletişim sayfalarında temiz metin |

### İndeksleme ve İlk Testler

Deneme modundaki kontrollerden sonra içeriği veritabanına yazın (`backend/` klasöründe):

```powershell
npm run crawl
```

Bu komut bölüm sitesinin ve Bologna'nın bütün belgelerini birlikte tarayıp `chunks` tablosuna yazıyor. Ardından arayüzden ders, seçmeli ders, kaynak kitap, yurt ve burs soruları sorun (ör. "5. yarıyıl teknik seçmeli dersler neler?", "Derin Öğrenme dersinin içeriği nedir?"). Geliştirme sırasında bu testlerde üç sorun bulundu; depodaki kod üçünün de düzeltilmiş hâlidir.

#### Öğretim elemanı bilgisinin eski olması

"Veri Yapıları dersini kim veriyor?" gibi sorularda Bologna'daki öğretim elemanı yazıyordu ama bu bilginin bu dönem için doğru olmadığı görüldü. Birkaç dersin sayfası tarayıcıda açılarak bilgilerin eski olduğu doğrulandı. Bu yüzden ders belgelerinden "Dersi Veren", "Koordinatör" ve "Yardımcılar" alanları çıkarıldı. Dersi veren öğretim elemanı artık dönemin ders programından alınıyor (bkz. Yeni Kaynaklar).

#### Kaynak kitapların güncelliği

Kaynak kitap ve ders notu listeleri de eski olabilir. Bu alanlar belgede "Bilgi paketindeki kaynaklar (güncel olmayabilir)" başlığıyla yazılıyor. Kitap sorulan cevapların sonuna "güncel kaynaklar için dersin öğretim elemanına danışın" notunu kod ekliyor (bkz. Arama ve Cevap Üretimi). Bu not önce modele bırakılmıştı ama model notu kitapla ilgisi olmayan cevaplara da ekledi.

#### İlgisiz sayfa

"Gelen yabancı öğrenciler" sayfasının (313) yeni gelen bölüm öğrencileriyle ilgisi olmadığına karar verildi. Sayfa listeden çıkarıldı ve parçaları veritabanından silindi; genel sayfa sayısı 23'ten 21'e indi. Depodaki `bolognaSources.ts` listesinde bu sayfa yok. Projeyi sıfırdan kuruyorsanız bu silme komutuna ihtiyacınız olmaz; yalnızca eski bir indeksi temizlemek için:

```powershell
docker exec -it cu_ceng_postgres psql -U cuceng -d cu_ceng_chatbot -c "DELETE FROM chunks WHERE metadata->>'source' LIKE '%curPageId=313%';"
```

### Verilen Kararlar

| Karar                                             | Seçim                        | Gerekçe                                                                                                      |
| ------------------------------------------------- | ---------------------------- | ------------------------------------------------------------------------------------------------------------ |
| Yeni kaynak                                       | OBS Bologna Bilgi Paketi     | Girişsiz ve herkese açık. Ders bilgilerini ve kampüs yaşamıyla ilgili genel bilgileri tek bir yerde topluyor |
| OBS'nin giriş gerektiren kısmı                    | Kullanılmadı                 | Bir kullanıcının şifresiyle tarama yapmak güvenlik ve yasal açıdan uygun değil                               |
| Ders kimliklerinin alınması                       | Postback                     | Test edildi ve kesin sonuç veriyor. Kimlikleri tahmin etmenin bir garantisi yok                              |
| HTML ayrıştırma                                   | cheerio                      | Alanların kimlikleriyle güvenilir seçimi sağlıyor. Düzenli ifadeler iç içe HTML'de kırılgan                  |
| Ders planının yapısı                              | Her yarıyıl için ayrı belge  | Her yarıyıl tek parçaya sığıyor ve yarıyıl sorularında listenin tamamı birlikte geliyor                      |
| AKTS iş yükü ve program çıktıları                 | Alınmadı                     | Öğrenci sorularına cevap vermeyen sayı tabloları                                                             |
| Bilgi paketi boş dersler                          | Ayrı belge oluşturulmadı     | Boş belgeler aramada asıl bilgiyi taşıyan parçaların yerini kaplayabilir                                     |
| Genel sayfaların başlığı                          | "Üniversite Geneli - …"      | Üniversite geneline ait bilgiyi bölüme ait bilgiden ayırt etmek                                              |
| Genel kayıt koşulları ve şehir hakkında sayfaları | Alınmadı                     | İlki güncel değil, ikincisi çok uzun ve bölümün kapsamının dışında                                           |
| Geçici ağ hataları                                | Bir kez yeniden deneme       | Uzun bir taramada tek bir kesinti yüzünden belge kaybedilmemesi                                              |
| Ders sorumluları                                  | Bologna'dan alınmadı         | Bilgiler eskiydi, güncel bilgi ders programından alınıyor                                                    |
| Kaynak kitaplar                                   | "Güncel olmayabilir" notuyla | Öğrencinin eski bir listeye güvenmemesi                                                                      |

### Karşılaşılan Sorunlar ve Çözümleri

| Sorun                                                                     | Neden                                                                                                                                                      | Çözüm                                                                                                      |
| ------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Menüdeki sayfaların adresi adres çubuğunda görünmüyor                     | Sayfalar ana sayfanın içine yükleniyor                                                                                                                     | Tarayıcının Ağ sekmesinden istek adresleri bulundu                                                         |
| Ders planında ders kimlikleri yok                                         | Ders detayına postback ile gidiliyor                                                                                                                       | Form tarayıcı gibi gönderildi ve kimlik yönlendirme adresinden alındı                                      |
| PowerShell'de form gönderilirken "Temel alınan bağlantı kapatıldı" hatası | PowerShell 5.1'in kullandığı .NET, büyük formları göndermeden önce sunucuya `Expect: 100-continue` başlığıyla izin soruyor ve bu sunucu bunu desteklemiyor | `[Net.ServicePointManager]::Expect100Continue = $false` ayarı yapıldı. Node.js'te bu sorun yaşanmıyor      |
| Beş ders dosyası neredeyse boş                                            | Bu derslerin bilgi paketi sisteme girilmemiş                                                                                                               | Boş dersler atlanıyor ve terminalde listeleniyor                                                           |
| Birden fazla değer bitişik yazıldı                                        | Satır sonları (`<br>`) metne çevrilirken kayboluyordu                                                                                                      | Satır sonları korundu, değerler madde listesi olarak yazıldı                                               |
| İletişim sayfasında harita yazıları                                       | Gömülü haritanın metni sayfaya karışıyordu                                                                                                                 | Bu satırlar metinden çıkarıldı                                                                             |
| Bir belge `terminated` hatasıyla kayboldu                                 | Sunucu bağlantıyı aktarım ortasında kapattı                                                                                                                | Hata alan istekler 3 saniye sonra bir kez daha deneniyor, hata mesajında dersin ya da sayfanın adı yazıyor |
| Dersi veren öğretim elemanı yanlış                                        | Bologna'daki bilgiler güncellenmemiş                                                                                                                       | Bu alanlar çıkarıldı                                                                                       |

### Öğrenilen Kavramlar

* **ASP.NET WebForms ve postback:** Sayfadaki etkileşimlerin gizli form alanlarıyla (`__VIEWSTATE`, `__EVENTTARGET`) sunucuya gönderilmesi ve sunucunun sayfayı yeniden üretmesi ya da başka bir sayfaya yönlendirmesi.
* **Oturum çerezi:** Sunucunun ilk istekte verdiği ve sonraki isteklerde geri gönderilen kimlik bilgisi (`Set-Cookie`, `Cookie`).
* **HTTP yönlendirmesi:** Sunucunun 302 durum kodu ve `Location` başlığıyla istemciyi başka bir adrese göndermesi. Crawler yönlendirmeyi takip etmeden (`redirect: "manual"`) bu başlıktan ders kimliğini okuyor.
* **DOM ayrıştırma:** HTML'i ağaç yapısına çevirip seçicilerle istenen alanları almak.
* **Veri kalitesi kontrolü:** Dosya boyutlarına, karakter kalıntılarına ve örnek belgelere bakarak çekilen verinin doğruluğunu indekslemeden önce denetlemek.
* **Yeniden deneme (retry):** Geçici hatalarda isteği kısa bir beklemeden sonra tekrarlamak.

### Sonraki Bölüm

Bu aşamanın sonunda crawler, bölüm sitesinin yanında Bologna Bilgi Paketi'nden 8 yarıyıllık ders planını, bilgi paketi dolu 68 dersin ayrıntılarını ve öğrencileri ilgilendiren 21 genel sayfayı çekip temiz metne çeviriyor ve indeksliyor. Böylece bölüm sitesinde bulunmayan ders içeriği, kaynak kitap, seçmeli ders, yurt, burs ve öğrenci topluluğu gibi bilgiler de chatbot'un kaynakları arasına giriyor.

Bu bilgiler indekslendikten sonra yapılan testlerde, bazı soruların (ders saatleri, devamsızlık, sınav tarihleri, hocaların alanları) cevabının hâlâ hiçbir kaynakta bulunmadığı ya da modelin doğru belgeyi bulamadığı görüldü. Yeni Kaynaklar bölümünde bu eksikleri kapatan kaynakları ekleyeceksiniz.
