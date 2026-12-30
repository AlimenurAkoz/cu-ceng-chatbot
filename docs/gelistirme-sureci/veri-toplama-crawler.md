# 🌐 Veri Toplama(Crawler)

Bu bölümde chatbot'un bilgi kaynağı, elle kaydedilen PDF'lerden bölümün resmî web sitesine taşınmaktadır. Sitenin yapısı incelenir, içeriği otomatik olarak çeken ve indeksleyen bir crawler yazılır. Ayrıca sunucu açılırken modellerin belleğe yüklenmesi (ısınma) ve cevap sürelerinin ölçülmesi anlatılmaktadır.

Bu bölümün sonunda:

1. `npm run crawl` komutu bölüm sitesinin 20 sayfasını ve form listesini çekip indeksleyecek.
2. Site güncellendiğinde aynı komutu çalıştırmak, değişikliğin chatbot'a yansıması için yeterli olacak.

### 1. Siteyi İnceleyin

#### 1.1 Sitenin yapısı

Herhangi bir siteyi taramadan önce sitenin otomatik erişim kurallarını içeren `robots.txt` dosyasına bakın:

```powershell
(Invoke-WebRequest -Uri https://ceng1.cumhuriyet.edu.tr/robots.txt -UseBasicParsing).Content
```

Dosya yerine sitenin ana HTML sayfası geldi. Sayfanın içinde sadece `<div id="root"></div>` ve bir JavaScript dosyası (`/assets/index-<özet>.js`) vardı. Bu, sitenin bir tek sayfalık uygulama (single-page application, SPA) olduğunu gösteriyor. Yani içerik HTML'in içinde gelmiyor, tarayıcıda JavaScript tarafından sonradan oluşturuluyor. Sunucu var olmayan her adres için aynı sayfayı döndürdüğü için sitede bir `robots.txt` dosyası da yok.

Bu yüzden sayfaların HTML'ini indirip içinden metin ayıklamak işe yaramıyor, çünkü HTML boş geliyor. Bunun yerine sitenin içeriği aldığı veri adresleri (API) kullanıldı. API'den gelen veri başlık ve metin olarak ayrılmış halde geliyor ve içinde menü, alt bilgi gibi gereksiz kısımlar olmuyor.

#### 1.2 API'nin bulunması

Tarayıcının geliştirici araçlarında (F12 → Network → Fetch/XHR) sayfalar arasında gezinirken sitenin içeriği herkese açık JSON adreslerinden aldığı görüldü:

| Adres                                      | İçerik                                                                                                         |
| ------------------------------------------ | -------------------------------------------------------------------------------------------------------------- |
| `GET /api/department-info/{sayfa-kimliği}` | Sayfanın bölümleri: `section_key` (bölüm türü), `title_tr` (başlık), `content_tr` (metin), `sort_order` (sıra) |
| `GET /api/forms`                           | 36 formun başlığı, açıklaması, kategorisi ve indirme bağlantısı                                                |

Bütün adresleri bulmak için sayfaları tek tek gezmek yerine sitenin JavaScript dosyasını indirebilirsiniz. Dosyanın adı site her güncellendiğinde değişir; güncel adı tarayıcıda F12 → Elements sekmesinde `<script>` etiketinde bulun ve aşağıdaki komutta değiştirin:

```powershell
$js = (Invoke-WebRequest -Uri https://ceng1.cumhuriyet.edu.tr/assets/index-DnmQbgxN.js -UseBasicParsing).Content
```

Dosyanın içindeki API adresleri ve sayfa yolları düzenli ifadelerle (regex) çıkarıldı:

```powershell
[regex]::Matches($js, '/api/[A-Za-z0-9_\-/]*') | ForEach-Object { $_.Value } | Sort-Object -Unique
[regex]::Matches($js, 'path:\s*"([^"]+)"') | ForEach-Object { $_.Groups[1].Value } | Sort-Object -Unique
```

Bu taramada `/api/department-info/` ile başlayan 34 sayfa adresi bulundu. İşletmede mesleki eğitim (7+1) sayfası sayfa yolları arasında vardı ama API adresi dosyada doğrudan geçmiyordu. Bu sayfanın adresi diğerlerinin adlandırma düzenine bakılarak bulundu ve denendiğinde çalıştığı görüldü. Sitenin kendi yönetim paneline ait `/api/auth/login` ve `/admin` adreslerine hiç dokunulmadı, sadece herkese açık okuma (GET) istekleri kullanıldı.

#### 1.3 Sayfaların seçilmesi

Hedef kitle bölüme yeni gelen lisans öğrencileri olduğu için bulunan adreslerden 20 sayfa ve form listesi seçildi.

| Grup    | Sayfalar                                                                                                                                                                 |
| ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Bölüm   | Genel bilgiler, iletişim, yönetim, idari personel, akademik personel                                                                                                     |
| Lisans  | Genel bilgiler, ders planı, haftalık ders programı, sınav kuralları, muafiyet, ön şartlı dersler, oryantasyon, danışmanlar, bitirme projesi, çift anadal/yandal, Erasmus |
| Staj    | Tanımlar ve genel kurallar, staj öncesi ve sonrası yapılacaklar, sık sorulan sorular, işletmede mesleki eğitim (7+1)                                                     |
| Formlar | 36 formun listesi (başlık, açıklama, indirme bağlantısı)                                                                                                                 |

Mühendislik Tamamlama programı, yüksek lisans sayfaları, ana sayfadaki tanıtım bölümleri, laboratuvar sayfaları ve haberler lisans öğrencilerinin sorularıyla doğrudan ilgili olmadığı için alınmadı. Formların sadece listesi alındı, çünkü form dosyalarının içi çoğunlukla boş doldurma alanlarından oluşuyor.

Kod yazmadan önce seçilen her adresin veri döndürdüğünü ve hangi bölüm türlerini içerdiğini PowerShell ile kontrol edebilirsiniz. İstekler arasında yarım saniye beklenir, böylece siteye yük bindirilmez:

```powershell
$base = 'https://ceng1.cumhuriyet.edu.tr/api/department-info/'
$slugs = 'bolum-genel','bolum-iletisim','kisiler-yonetim','kisiler-idari','kisiler-akademik','lisans-genel','lisans-dersler','lisans-ders-programi','lisans-sinav','lisans-muafiyet','lisans-onsartli','lisans-oryantasyon','lisans-danisman','lisans-bitirme','lisans-ciftanadal','lisans-erasmus','staj-tanimlar','staj-onemli','staj-sss','staj-7-1'
foreach ($s in $slugs) { try { $r = @(Invoke-RestMethod -Uri ($base + $s)); "{0}: {1}" -f $s, (($r | ForEach-Object { $_.section_key } | Sort-Object -Unique) -join ', ') } catch { "{0}: HATA {1}" -f $s, $_.Exception.Message }; Start-Sleep -Milliseconds 500 }
```

Form listesine de bakın:

```powershell
Invoke-RestMethod -Uri https://ceng1.cumhuriyet.edu.tr/api/forms | ConvertTo-Json -Depth 5
```

20 adresin hepsi veri döndürmeli.

### 2. Kaynak Listesini Yazın

`src/crawler/sources.ts` dosyası taranacak sayfaları ve tarama kurallarını tek yerde tutar:

```ts
export const SITE_BASE = "https://ceng1.cumhuriyet.edu.tr";
export const REQUEST_DELAY_MS = 500;
export const USER_AGENT = "cu-ceng-chatbot/1.0 (staj projesi; bolum belgelerinin indekslenmesi)";

export const PAGES: PageSource[] = [
    { slug: "bolum-genel", title: "Bölüm Hakkında - Genel Bilgiler", path: "/bolum/genel" },
    // ... 20 sayfa
];
```

| Alan               | Açıklama                                                                                   |
| ------------------ | ------------------------------------------------------------------------------------------ |
| `slug`             | API'deki sayfa kimliği (`/api/department-info/{slug}`)                                     |
| `title`            | Belgenin Türkçe başlığı. Her parçanın başına eklenir ve arayüzde kaynak adı olarak görünür |
| `path`             | Sayfanın sitedeki adresi. Kaynak bağlantısı olarak kullanılır                              |
| `REQUEST_DELAY_MS` | İstekler arasında yarım saniye bekleme                                                     |
| `USER_AGENT`       | Crawler'ın kim olduğunu ve neden tarama yaptığını siteye söyler                            |

Tam dosya: [`backend/src/crawler/sources.ts`](https://github.com/AlimenurAkoz/cu-ceng-chatbot/blob/main/backend/src/crawler/sources.ts)

### 3. İçeriği Çekin ve Metne Çevirin

`src/crawler/fetchSite.ts` dosyası her sayfayı API'den çeker ve okunabilir metne çevirir. Bütün kaynaklar için ortak belge yapısı da bu dosyada tanımlıdır:

```ts
export interface CrawledDoc {
    source: string;   // kısa kimlik, ör. "ceng:staj-sss"
    title: string;    // belge başlığı
    url: string;      // sayfanın adresi; veritabanında kaynak kimliği
    text: string;     // temizlenmiş metin
    files: string[];  // sayfadaki dosya bağlantıları
}
```

`content_tr` alanının biçimi bölümden bölüme değişebildiği için üç biçim de desteklenir:

| Biçim                                 | Yapılan işlem                                                                                                                   |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| JSON metni (ör. soru-cevap listeleri) | Ayrıştırılır ve okunabilir metne çevrilir. `id`, `icon`, `color` gibi alanlar atlanır                                           |
| HTML                                  | `<br>`, `<p>`, `<li>` ve tablo hücreleri satır ve madde yapısına çevrilir, etiketler silinir, `&amp;` gibi HTML kodları çözülür |
| Düz metin                             | Olduğu gibi alınır                                                                                                              |

Her belge `# Sayfa başlığı` ve `## Bölüm başlığı` yapısıyla oluşturulur. Hata veren bir sayfa diğerlerinin çekilmesini durdurmaz, bütün hatalar en sonda birlikte gösterilir.

Tam dosya: [`backend/src/crawler/fetchSite.ts`](https://github.com/AlimenurAkoz/cu-ceng-chatbot/blob/main/backend/src/crawler/fetchSite.ts)

> **Depodaki dosya hakkında:** Depodaki `fetchSite.ts`, akademik personel bilgilerini etiketli yazan ve ayrı bir "Tüm Akademik Kadro Listesi" belgesi üreten eklemeleri de içerir. Bunlar Yeni Kaynaklar bölümünde anlatılıyor. Dosyayı şimdiden bu hâliyle kullanabilirsiniz; bu yüzden taramada 21 yerine 22 belge göreceksiniz.

### 4. İndeksleme Fonksiyonunu Yazın

Belge İndeksleme bölümündeki `ingest.ts`, eski parçaları silip yenilerini iki ayrı adımda ekliyordu. Ekleme yarıda kalırsa belge, betik tekrar çalıştırılana kadar indekste hiç bulunmuyordu. Crawler için bu iş tek bir veritabanı işleminde (transaction) yapılır.

`src/crawler/indexer.ts` içindeki `indexDocument` fonksiyonu her belge için:

1. Metni 1500 karakterlik, 300 karakter örtüşmeli parçalara böler.
2. Her parçanın başına belgenin başlığını ekler. Böylece sayfanın ortasından kesilmiş bir parça da hangi konuya ait olduğunu taşır ve arama isabeti artar.
3. Parçaların vektörlerini hesaplar.
4. Belgenin eski parçalarını silip yenilerini tek bir transaction içinde ekler. Bir hata olursa işlem geri alınır (`ROLLBACK`) ve belge yarım kalmaz.

```ts
const vectors = await embeddings.embedDocuments(texts);   // yavaş iş transaction'dan önce

const client = await pool.connect();
try {
    await client.query("BEGIN");
    await client.query(`DELETE FROM ${CHUNKS_TABLE} WHERE metadata->>'source' = $1`, [doc.url]);
    for (const [i, text] of texts.entries()) {
        await client.query(
            `INSERT INTO ${CHUNKS_TABLE} (id, embedding, content, metadata)
             VALUES (gen_random_uuid(), $1::vector, $2, $3::jsonb)`,
            [JSON.stringify(vectors[i]), text, metadata],
        );
    }
    await client.query("COMMIT");
} catch (err) {
    await client.query("ROLLBACK");
    throw err;
} finally {
    client.release();
}
```

* Embedding hesaplaması yavaş olduğu için transaction başlamadan önce yapılır. Böylece veritabanı işlemi uzun süre açık kalmaz.
* Transaction için havuzdan tek bir bağlantı alınır (`pool.connect()`) ve iş bitince geri verilir (`release()`). `BEGIN` ile `COMMIT` aynı bağlantıda çalışmalıdır.
* Parçaların kaynağı (`metadata.source`) olarak sayfanın adresi kaydedilir, örneğin `https://ceng1.cumhuriyet.edu.tr/lisans/staj/sss`. Bu adres hem yeniden indekslemede silinecek parçaları bulmak hem de arayüzde tıklanabilir bağlantı göstermek için kullanılır.

Dosyada ayrıca belirli kaynakları (`removeSources`) ya da bir adresle başlayan bütün kaynakları (`removeSourcePrefix`) silen iki yardımcı fonksiyon vardır.

Tam dosya: [`backend/src/crawler/indexer.ts`](https://github.com/AlimenurAkoz/cu-ceng-chatbot/blob/main/backend/src/crawler/indexer.ts)

### 5. Tarama Betiğini Yazın

Depodaki `crawl.ts` projenin son hâlidir ve sonraki bölümlerde eklenecek bütün kaynakları tarar. Bu bölümde yalnızca bölüm sitesini tarayan şu hâlini yazın (`src/scripts/crawl.ts`):

```ts
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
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
    const errors = [...site.errors];

    // Gözle kontrol için metinleri dosyaya da yaz
    await mkdir(OUT_DIR, { recursive: true });
    for (const doc of site.docs) {
        await writeFile(path.join(OUT_DIR, `${doc.source.replace(":", "_")}.md`), doc.text, "utf8");
    }

    if (dryRun) {
        console.log(`Deneme modu: ${site.docs.length} belge dosyaya yazıldı, veritabanına dokunulmadı.`);
    } else {
        const removed = await removeSources(LEGACY_SOURCES);
        console.log(`Eski kaynaklardan silinen parça: ${removed}`);

        const results: { belge: string; parça: number }[] = [];
        for (const doc of site.docs) {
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

* `--dry` (deneme modu) verilirse metinler yalnızca `data/crawled/` klasörüne yazılır, veritabanına dokunulmaz.
* Metinler her çalıştırmada gözle kontrol için `data/crawled/` klasörüne de yazılır. Kaynak adındaki `:` karakteri Windows'ta dosya adında kullanılamadığı için `_` ile değiştirilir.
* `LEGACY_SOURCES`, Belge İndeksleme bölümünde elle kaydettiğiniz PDF'lerin parçalarını siler, çünkü bu içerik artık doğrudan siteden geliyor.

### 6. Çalıştırın

#### 6.1 Deneme modu

`backend/` klasöründe:

```powershell
npm run typecheck
npm run crawl -- --dry
```

Çıktıları kontrol edin:

```powershell
Get-ChildItem ..\data\crawled
Get-Content ..\data\crawled\ceng_staj-sss.md -Encoding UTF8 -TotalCount 30
```

Soru-cevap ve kural listelerinin içinde JSON ya da HTML artığı kalmadan okunabilir metne çevrildiğini görmelisiniz.

#### 6.2 Eski belgeleri arşivleyin

Belge İndeksleme bölümünde kaydettiğiniz PDF'leri `data/raw/` klasöründen çıkarın. `npm run ingest` tekrar çalıştırılırsa geri eklenmesinler diye silmek yerine arşiv klasörüne taşıyın (kökte):

```powershell
New-Item -ItemType Directory -Force data\raw-arsiv
Move-Item data\raw\general-information.pdf, data\raw\internship-general.pdf, data\raw\internship-important.pdf data\raw-arsiv\
```

#### 6.3 İndeksleme

`backend/` klasöründe:

```powershell
npm run crawl
```

Betik önce eski PDF'lerin parçalarını siler, sonra her belgeyi indeksler ve kaç parça yazıldığını tablo olarak gösterir. Veritabanında kontrol edin:

```powershell
docker exec -it cu_ceng_postgres psql -U cuceng -d cu_ceng_chatbot -c "SELECT metadata->>'source' AS kaynak, count(*) FROM chunks GROUP BY 1 ORDER BY 1;"
```

Listede yalnızca `https://ceng1.cumhuriyet.edu.tr/...` adresleri görünmeli.

### 7. Açılışta Isınma

Sohbet Arayüzü bölümünde ilk sorunun, modellerin belleğe yüklenmesi yüzünden uzun sürdüğü görülmüştü. Depodaki `server.ts` dosyasında bu yüzden bir ısınma fonksiyonu vardır:

```ts
async function warmUp(): Promise<void> {
    const start = performance.now();
    try {
        await embeddings.embedQuery("ısınma");
        await chatModel.invoke("Merhaba");
        console.log(`Modeller hazır (${Math.round(performance.now() - start)} ms)`);
    } catch (err) {
        console.error("Isınma başarısız (sunucu yine de çalışıyor):", err);
    }
}
void warmUp();
```

* Sunucu açıldıktan sonra arka planda embedding modeline kısa bir metin, sohbet modeline kısa bir mesaj gönderilir ve iki model belleğe yüklenir.
* `void warmUp()` fonksiyonun bitmesini beklemez; sunucu bu sırada istek almaya devam eder.
* Modeller sırayla yüklenir, çünkü 4 GB ekran kartı belleğinde ikisini aynı anda yüklemek çakışmaya yol açabilir.
* Ollama kapalıysa sunucu çökmez, yalnızca uyarı yazar.

```powershell
npm run dev
```

Sunucu açıldıktan birkaç saniye sonra terminalde `Modeller hazır (… ms)` mesajı görünür. İki modelin de bellekte olduğunu kontrol edin:

```powershell
ollama ps
```

### Cevap Süresi Analizi

Geliştirme sırasında cevapların yavaş geldiği fark edildi. Darboğazı bulmak için backend'in her cevapla birlikte döndürdüğü süre bilgileri kullanıldı. Önce tek bir soru gönderildi:

```powershell
$body = '{"question":"Staj kaç iş günü?"}'
Measure-Command { $r = Invoke-WebRequest -Uri http://localhost:3000/api/chat -Method Post -ContentType 'application/json; charset=utf-8' -Body ([System.Text.Encoding]::UTF8.GetBytes($body)) -UseBasicParsing -TimeoutSec 300; $r.Content | Out-Host } | Select-Object TotalSeconds
```

Sonra geçmişle birlikte bir devam sorusu gönderildi:

```powershell
$body = '{"question":"Peki staj defteri nasıl doldurulur?","history":[{"role":"user","content":"Staj kaç iş günü?"},{"role":"assistant","content":"Staj toplam en az 45 iş günüdür."}]}'
Measure-Command { $r = Invoke-WebRequest -Uri http://localhost:3000/api/chat -Method Post -ContentType 'application/json; charset=utf-8' -Body ([System.Text.Encoding]::UTF8.GetBytes($body)) -UseBasicParsing -TimeoutSec 300; $r.Content | Out-Host } | Select-Object TotalSeconds
```

| Ölçüm                              | Tek soru  | Devam sorusu |
| ---------------------------------- | --------- | ------------ |
| Arama (`searchMs`)                 | 924 ms    | 130 ms       |
| Soru yeniden yazma (`rewriteMs`)   | -         | 1 453 ms     |
| Modele giden metin (`inputTokens`) | 1 854     | 1 903        |
| Cevap üretimi (`answerMs`)         | 12 542 ms | 45 426 ms    |
| Toplam (pilde)                     | 13,6 sn   | 47,0 sn      |

Arama ve soru yeniden yazma adımlarının hızlı olduğu, sürenin neredeyse tamamının cevap üretiminde geçtiği görüldü. Cevap uzadıkça süre de uzuyordu. `ollama ps` çıktısına göre sohbet modelinin %34'ü işlemcide çalışıyor, çünkü iki model 4 GB'lık ekran kartı belleğine birlikte sığmıyor.

Aynı ölçümler bilgisayar prize takılıp Windows'ta güç modu "En iyi performans" yapılarak tekrarlandı:

| Soru         | Pilde   | Prizde | Hızlanma         |
| ------------ | ------- | ------ | ---------------- |
| Tek soru     | 13,6 sn | 4,0 sn | yaklaşık 3,4 kat |
| Devam sorusu | 47,0 sn | 9,3 sn | yaklaşık 5 kat   |

Yavaşlığın asıl sebebi dizüstü bilgisayarın pildeyken yaptığı güç tasarrufu. Pildeyken işlemci ve ekran kartı daha düşük hızda çalışıyor. Modelin bir kısmı işlemcide çalıştığı için bu da cevap üretimini doğrudan yavaşlatıyor. Kodda bir değişiklik yapmaya gerek görülmedi. Siz de ölçüm ve demo yaparken bilgisayarı prize takın ve "En iyi performans" modunu seçin.

### Kontrol

| Kontrol                                      | Beklenen                                                                                |
| -------------------------------------------- | --------------------------------------------------------------------------------------- |
| `npm run crawl -- --dry`                     | Hata yok, `data/crawled/` altında belge dosyaları                                       |
| `npm run crawl`                              | Her belge için parça sayısı tablosu, "Hatalar" satırı yok                               |
| Kaynak sorgusu                               | Yalnızca site adresleri, eski PDF'ler yok                                               |
| Arayüzden "Staj komisyonu kimlerden oluşur?" | Hoca isimleriyle doğru cevap (bu bilgi eski PDF'lerde yoktu, yalnızca canlı sitede var) |
| `npm run dev`                                | Birkaç saniye sonra `Modeller hazır`                                                    |

### Verilen Kararlar

| Karar                | Seçim                                       | Gerekçe                                                                      |
| -------------------- | ------------------------------------------- | ---------------------------------------------------------------------------- |
| Veri kaynağı         | Elle kaydedilen PDF'ler yerine bölüm sitesi | İçeriğin güncel olması ve belgeleri elle yönetmeye gerek kalmaması           |
| Veriyi çekme yöntemi | Sitenin JSON API'si                         | Site SPA olduğu için HTML boş geliyor. API ise düzenli ve temiz veri veriyor |
| Sayfa seçimi         | 20 sayfa ve form listesi                    | Hedef kitle yeni lisans öğrencileri                                          |
| Formlar              | Sadece liste                                | Form dosyaları çoğunlukla boş şablon                                         |
| Silme ve ekleme      | Tek transaction                             | İndeksin yarım kalmaması                                                     |
| Kaynak kimliği       | Sayfa adresi (URL)                          | Hem silme anahtarı hem de arayüzde bağlantı olarak kullanılabilmesi          |
| Isınma               | Arka planda ve sırayla                      | Sunucuyu bekletmeden ilk sorunun hızlanması                                  |

### Karşılaşılan Sorunlar ve Çözümleri

| Sorun                                                                    | Neden                                                        | Çözüm                                                                                           |
| ------------------------------------------------------------------------ | ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| `robots.txt` isteğine HTML sayfası geldi                                 | Site SPA ve sunucu her adrese aynı sayfayı döndürüyor        | Sitenin yapısı bu sayede anlaşıldı ve JSON API kullanıldı                                       |
| PowerShell'de API çıktıları `System.Object[]` olarak göründü             | PowerShell 5.1 JSON dizisini tek bir nesne olarak paketliyor | Diziyi önce bir değişkene atayın (`$r = @(...)`), sonra işleyin. Node.js'te böyle bir sorun yok |
| `data/crawled` klasörü `backend/` altında oluştu ama `data/raw` kökteydi | Yol, komutun çalıştırıldığı klasöre göre hesaplanıyordu      | Çıktı yolu `path.resolve("..", "data", "crawled")` yapıldı                                      |
| Cevaplar yavaş                                                           | Pil modundaki güç tasarrufu                                  | Prizde ve "En iyi performans" modunda çalışmak                                                  |

### Öğrenilen Kavramlar

* **Tek sayfalık uygulama (SPA):** İçeriğin sunucudan HTML olarak gelmemesi, tarayıcıda JavaScript ile oluşturulması.
* **robots.txt ve nazik tarama:** Sitenin otomatik erişimle ilgili kuralları. İstekler arasında beklemek ve kim olduğunu belirten bir User-Agent kullanmak.
* **Dokümantasyonu olmayan bir API'yi bulmak:** Tarayıcının ağ sekmesi ve sitenin JavaScript dosyası taranarak veri adreslerini bulmak.
* **Transaction:** `BEGIN`, `COMMIT` ve `ROLLBACK` ile birden fazla işlemin ya hep birlikte ya da hiç yapılmaması.
* **Bağlantı havuzu (connection pool):** Transaction için havuzdan bir bağlantı alıp iş bitince geri vermek.
* **Isınma (warm-up):** Modelleri ilk istekten önce belleğe yüklemek.
* **Darboğaz analizi:** Toplam süreyi adımlara bölerek yavaş olan adımı ölçerek bulmak ve güç modu gibi dış etkenleri ayırt etmek.

### Sonraki Bölüm

Chatbot artık bölüm sitesindeki güncel içerikle cevap veriyor. Ancak ders içerikleri, seçmeli dersler, yurtlar ve burslar gibi konular bölüm sitesinde yok. Kaynakların Genişletilmesi bölümünde bu bilgileri OBS'nin Bologna Bilgi Paketi'nden çekeceksiniz.
