# 🔍 Arama ve Cevap Üretimi

Bu bölümde arama ve cevap üretimi projenin son hâline getirilmektedir. Yeni kaynaklar eklendikten sonra yapılan testlerde iki tür hata görüldü:

* **Arama hataları:** Bilgi indekste olduğu hâlde doğru parça bulunamıyordu. Örneğin "CC ile dersi geçer miyim?" sorusunda yönetmeliğin ilgili maddesi gelmiyordu.
* **Model hataları:** Doğru parça modele ulaştığı hâlde 4 milyar parametreli model cevabı yanlış ya da eksik yazıyordu. Örneğin saat aralığını hesaplayamıyor, uzun bir listeyi yarıda bırakıyordu.

Model değiştirilmedi ve ince ayar (fine-tuning) yapılmadı. Bütün değişiklikler RAG hattında yapıldı.

Bu bölümün hedefleri:

1. Aramanın nadir ama belirleyici kelimeleri de yakalaması
2. Prompt'un sadeleştirilmesi ve modelin uygulayamadığı biçim kurallarının kodla uygulanması
3. Modelin zorlandığı soru türlerinde kesin bilginin kodla hazırlanması ya da cevabın doğrudan kodla yazılması
4. Chatbot'un hocalar ve dersler hakkında değerlendirme yapmasının ve bölüm dışı sorulara cevap vermesinin önlenmesi
5. Devam sorularındaki yanlış yeniden yazmaların önlenmesi

### Bu Bölümde Yapılacaklar

Bu bölümde yeni bir paket kurulmaz. Yapılacaklar:

| Dosya                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      | Yapılacak                                                                                |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------- |
| [`answer.ts`](https://github.com/AlimenurAkoz/cu-ceng-chatbot/blob/main/backend/src/rag/answer.ts)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Belge İndeksleme bölümündeki temel hâli depodaki son hâliyle değiştirin                  |
| [`courseLoad.ts`](https://github.com/AlimenurAkoz/cu-ceng-chatbot/blob/main/backend/src/rag/courseLoad.ts)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | Yeni dosya: ders yükü cevabı                                                             |
| [`topics.ts`](https://github.com/AlimenurAkoz/cu-ceng-chatbot/blob/main/backend/src/rag/topics.ts), [`jsonFile.ts`](https://github.com/AlimenurAkoz/cu-ceng-chatbot/blob/main/backend/src/rag/jsonFile.ts), [`schedule.ts`](https://github.com/AlimenurAkoz/cu-ceng-chatbot/blob/main/backend/src/rag/schedule.ts), [`areas.ts`](https://github.com/AlimenurAkoz/cu-ceng-chatbot/blob/main/backend/src/rag/areas.ts), [`courses.ts`](https://github.com/AlimenurAkoz/cu-ceng-chatbot/blob/main/backend/src/rag/courses.ts), [`publications.ts`](https://github.com/AlimenurAkoz/cu-ceng-chatbot/blob/main/backend/src/rag/publications.ts) | Yeni Kaynaklar bölümünde oluşturdunuz; bu bölümde ne yaptıkları anlatılıyor              |
| [`rewrite.ts`](https://github.com/AlimenurAkoz/cu-ceng-chatbot/blob/main/backend/src/rag/rewrite.ts)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Sohbet Arayüzü bölümünde son hâliyle oluşturdunuz; anlam kontrolü bu bölümde anlatılıyor |

Değişikliklerden sonra (`backend/` klasöründe):

```powershell
npm run typecheck
npm run dev
```

Bu noktada backend projenin son hâline gelmiş olur. Bölümün sonundaki "Kontrol" tablosundaki soruları arayüzden sorarak her yolun çalıştığını görebilirsiniz.

### Genel Akış

```
Soru
 │
 ├─ Değerlendirme sorusu mu? ("hoca iyi mi", "ders zor mu") ──── evet ──► sabit cevap (model yok)
 │
 ├─ Ders yükü, alana göre hoca, konuya göre ders ya da yayın sorusu mu? ── evet ──► cevabı kod yazar
 │
 ├─ Hibrit arama: vektör (12) + tam metin (12) → RRF → kaynak başına en fazla 2 parça
 │
 ├─ Ders programı ya da takvim sorusu mu? ── evet ──► kod kesin bilgiyi en başa koyar
 │
 ├─ İlgili parça var mı? ── hayır ──► "bulunamadı" (model yok)
 │
 └─ Model 4 parçayla cevabı yazar ──► kod biçimi temizler ──► cevap + kaynaklar
```

Bütün bu adımlar `rag/answer.ts` içindeki `answerQuestion` fonksiyonunda sırayla çalışır.

### Hibrit Arama

Belge İndeksleme aşamasından beri arama yalnızca vektörlerle yapılıyordu. Vektör araması anlamı yakalıyor, ama "CC", "devamsızlık", "BM215" gibi kısa ve nadir kelimelerde doğru belgeyi kaçırabiliyordu. Bu kelimeler sorunun cevabını belirleyen kelimeler olduğu için aramaya kelime eşleşmesi de eklendi.

Arama artık tek bir SQL sorgusunda iki yöntemle yapılıyor:

| Parça              | Açıklama                                                                                                                                                                                                                 |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Vektör araması     | Talimat önekli soru vektörüne anlamca en yakın 12 parça (cosine mesafesi)                                                                                                                                                |
| Tam metin araması  | PostgreSQL'in `turkish` sözlüğüyle kelime kökleri eşleştiriliyor. Her kelime IDF ile ağırlıklandırılıyor: çok belgede geçen kelimelerin etkisi düşük, az belgede geçenlerinki yüksek. En yüksek puanlı 12 parça alınıyor |
| Birleştirme        | Reciprocal Rank Fusion (RRF, k=60). Her parçanın puanı iki listedeki sırasından hesaplanıyor: `1/(60 + vektör sırası) + 1/(60 + kelime sırası)`                                                                          |
| Çeşitlilik         | Aynı kaynaktan en fazla 2 parça alınıyor, modele en iyi 4 parça gidiyor                                                                                                                                                  |
| İlgililik kontrolü | Hiçbir parçada kelime eşleşmesi yoksa ve en yakın parçanın anlam uzaklığı 0,6'dan büyükse model çağrılmadan "bulunamadı" cevabı veriliyor                                                                                |

RRF'in avantajı, iki yöntemin puanlarını aynı ölçeğe getirmek gerekmemesi. Cosine mesafesi ile IDF puanı karşılaştırılamaz, ama sıraları karşılaştırılabilir.

"zekâ" ve "zeka" gibi yazım farkları eşleşsin diye şapkalı harfler hem soruda hem belgelerde sadeleştiriliyor (`translate(metin, 'âîû', 'aiu')`).

Sorgunun yapısı:

```sql
WITH terms AS (...),   -- sorudaki kelime kökleri
     docs  AS (...),   -- her parçanın tsvector'ü
     df    AS (...),   -- her kelimenin geçtiği parça sayısı
     kw    AS (...),   -- IDF puanına göre kelime sırası (ilk 12)
     vec   AS (...)    -- cosine mesafesine göre vektör sırası (ilk 12)
SELECT content, metadata, distance, keyword,
       1/(60 + vec.r) + 1/(60 + kw.r) AS score
...
ORDER BY score DESC, distance ASC
```

### Prompt

Prompt sadeleştirildi ve 8 kurala indirildi:

| Kural                                                                            | Amaç                                                                                              |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| 1. Kaynaklarda olmayan bilgiyi ekleme                                            | Cevabın belgelere dayanması                                                                       |
| 2. Cevap yoksa sabit "bulunamadı" cümlesi, kısmen varsa bilinen kısım            | Uydurmanın önlenmesi                                                                              |
| 3. Her bilginin sonuna `[1]` biçiminde kaynak numarası, sonda kaynak listesi yok | Arayüzün kaynakları numaraya göre süzebilmesi                                                     |
| 4. Kısa ve doğrudan cevap, liste sorularında listenin tamamı                     | Gereksiz açıklamaların önlenmesi                                                                  |
| 5. Koşullu kuralları "Evet/Hayır" ile başlamadan, koşuluyla aktar                | "Zorunlu hazırlığı olan bölümlerde..." gibi kuralların bu bölüm için geçerliymiş gibi yazılmaması |
| 6. Terimler sözlüğü                                                              | Öğrencinin kullandığı ifadelerin belgelerdeki karşılıklarına bağlanması                           |
| 7. Türkçe ve düz metin                                                           | Biçim işaretlerinin önlenmesi                                                                     |
| 8. Değerlendirme yapma, bölüm dışı sorulara cevap verme                          | Kapsam sınırı                                                                                     |

**Terimler sözlüğü:**

* "AGNO" veya "GANO" = yönetmelikteki "GNO (Genel Not Ortalaması)". "ANO" yönetmelikte ayrıca tanımlı değil.
* "Devamsızlık sınırı" = yönetmelikteki devam zorunluluğu oranları.
* Makine öğrenmesi, derin öğrenme ve yapay sinir ağları yapay zekâ alanında.

Modele her soruda Türkiye saatine göre **bugünün tarihi** de veriliyor. Böylece "Ders kaydı bitti mi?" gibi sorular takvimle karşılaştırılarak cevaplanabiliyor.

### Cevap Temizliği

Küçük model bazı biçim kurallarını tutarlı uygulayamıyor. Prompt'a yeni kural eklemek yerine bu kurallar kodla uygulanıyor (`cleanAnswer`):

| Sorun                                                    | Kodun yaptığı                                                                                 |
| -------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `**kalın**` işaretleri                                   | Siliniyor                                                                                     |
| Cevaba karışan Çince karakterler                         | Siliniyor (modelin çok dilli eğitiminden geliyor)                                             |
| Cevap sonuna eklenen "Kaynaklar: \[1], \[2]" blokları    | Siliniyor                                                                                     |
| "Bulunamadı" cümlesi gerçek bir cevapla birlikte gelmesi | Cümle çıkarılıyor. Geriye sadece "\[1]" gibi numaralar kalıyorsa cevap "bulunamadı" sayılıyor |

API cevabına `notFound` alanı eklendi. "Bulunamadı" cevaplarında arayüz kaynak listesini göstermiyor.

Bologna'dan gelen kaynak kitap listesi kullanıldıysa ve soru kitapla ilgiliyse, cevabın sonuna "Bu liste Bologna bilgi paketinden alınmıştır ve güncel olmayabilir" notunu kod ekliyor.

### Üç Cevap Düzeyi

Testlerde her soru türünde modelin başarısı ölçüldü ve cevabı kimin yazacağına buna göre karar verildi. Böylece projede üç düzey ortaya çıktı:

| Düzey                     | Soru türleri                                                                         | Neden                                                   |
| ------------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------- |
| 1. Model serbest yazar    | Staj, yönetmelik, genel bölüm bilgisi (soruların çoğu)                               | Model kısa bilgiyi kaynaktan doğru aktarıyor            |
| 2. Kod süzer, model yazar | Ders günü ve saati, dersin yeri, akademik takvim                                     | Bilgi kısa ama bulunması hesap ve süzme istiyor         |
| 3. Kod süzer ve yazar     | Alana göre hoca, konuya göre ders, hoca yayınları, ders yükü, değerlendirme soruları | Cevap uzun bir liste ya da model ısrarla yanlış yazıyor |

Soruları tanıyan bütün kurallar aynı **konu sözlüğünü** (`rag/topics.ts`) kullanıyor. Her konu (yapay zekâ, siber güvenlik, görüntü işleme, veritabanı vb.) için soruda, AVESİS alanlarında, ders adında, ders içeriğinde ve yayın başlığında aranacak ifadeler ayrı tutuluyor. Örneğin "siber güvenlik" ders adında sadece "güvenlik" diye aranmıyor, yoksa "İş Sağlığı ve Güvenliği" dersi de ana listeye girerdi.

Türkçe harfler JavaScript'teki `\b` kelime sınırına uymuyor ("salı" kelimesindeki "ı" kelime karakteri sayılmıyor). Bu yüzden kelime sınırları Unicode harf sınıfıyla yazıldı:

```ts
const TAKE = /(?<!\p{L})al[ıi]?(n|abil|ır|ir|mak|ma)/u;
```

### Düzey 2: Kod Süzer, Model Yazar

#### Ders programı

"Salı 10:00'da hangi ders var?" sorusunda model, ders programı belgesindeki saat aralıklarını karşılaştıramıyor ve yanlış dersi yazıyordu. Artık `rag/schedule.ts`:

1. Sorudan günü (bugün ve yarın dahil, Türkiye saatine göre), saati, sınıfı ve öğretim türünü çıkarıyor.
2. `ders-programi.json` dosyasından uyan ders saatlerini süzüyor.
3. Süzülmüş listeyi modelin önüne en başa koyuyor. Ders programının diğer belgeleri bu durumda modele gönderilmiyor, çünkü "Perşembe II. öğretim" sorusunda fazladan ders yazılmasına yol açıyorlardı.

Soruda gün yoksa ama yer soran bir ifade ("nerede", "hangi derslik", "hangi katta") ve bir ders adı ya da kodu varsa ("Veri Yapıları dersi nerede yapılıyor?") o dersin bütün saatleri ve derslikleri süzülüyor. Bu eklenmeden önce arama dersin Bologna belgesini getiriyor, model derslik bilgisini hiç görmüyordu.

#### Akademik takvim

"Final sınavları ne zaman?" sorusunda "final" ve "sınav" kelimeleri yönetmelikte de geçtiği için yönetmelik maddeleri öne çıkıyordu. Soruda tarih soran bir ifade ("ne zaman", "hangi gün", "bitti mi") ile bir takvim olayı ("kayıt", "final", "bütünleme", "tatil") birlikte geçiyorsa takvim belgeleri en başa konuyor. Soruda "hazırlık", "muafiyet" ya da "İngilizce" geçiyorsa Yabancı Diller Yüksekokulu takvimi seçiliyor.

### Düzey 3: Cevabı Kod Yazar

#### Alana göre hoca

İlk sürümde kod alanla eşleşen hocaların tam listesini hazırlayıp modelin önüne koyuyor, cevabı yine model yazıyordu. Testte bunun yetmediği görüldü:

* "Hangi hoca görüntü işleme ile ilgileniyor?" sorusunda liste 4 hocayı içerdiği hâlde model sadece 2'sini yazdı.
* "Hocaların çalışma alanları neler?" sorusunda 14 hocalık liste, 400 token'lık cevap sınırına takılıp yarıda kesildi.

| Seçenek                                                               | Artı                                                               | Eksi                                                             |
| --------------------------------------------------------------------- | ------------------------------------------------------------------ | ---------------------------------------------------------------- |
| A. Cevabı kod yazar, model çağrılmaz                                  | Liste her zaman tam, kesilmiyor, uydurma yok, cevap anında geliyor | Cevap sabit bir kalıpta                                          |
| B. Prompt'a "listeyi eksiksiz aktar" kuralı ve daha uzun cevap sınırı | Doğal cümleler                                                     | Benzer kural zaten vardı ve uygulanmadı, garanti yok, daha yavaş |

A seçildi (`rag/areas.ts`). Cevap süresi 7-25 saniyeden 7-9 milisaniyeye indi. Kaynak olarak eşleşen her hocanın AVESİS profili gösteriliyor.

* Soruda hoca adı geçiyorsa ("Hidayet Takcı'nın alanları neler?") kod devreye girmiyor, soru hoca kartı üzerinden modele gidiyor.
* Konu sözlükte yoksa ve sorudaki kelimeler hiçbir alanla eşleşmiyorsa soru normal aramaya bırakılıyor. Böylece "Bitirme projesi alanında danışman kim olur?" gibi sorulara yanlışlıkla "böyle bir alan yok" cevabı verilmiyor.

#### Konuya göre ders

"Yapay zekâ dersleri hangileri?" sorusunda ilgili dersler aramada farklı belgelere dağıldığı için modele hepsi ulaşmıyordu ve model sadece Derin Öğrenme dersini yazıyordu. Bunun için crawl sırasında Bologna ders planından bir ders kataloğu (`dersler.json`, 73 ders) üretiliyor.

| Seçenek                              | Artı                                | Eksi                                                             |
| ------------------------------------ | ----------------------------------- | ---------------------------------------------------------------- |
| A. Sadece ders adı                   | Kesin sonuç                         | Adında konu geçmeyen ilgili dersler kaçar (ör. Veri Madenciliği) |
| B. Ad + amaç/içerik, tek liste       | Geniş kapsam                        | Gürültülü                                                        |
| C. Ad + amaç/içerik, iki ayrı başlık | Ana liste kesin, ikinci liste geniş | Biraz daha fazla iş                                              |

C seçildi (`rag/courses.ts`). Cevapta önce adı konuyla eşleşen dersler, ayrı bir başlık altında da amacında veya içeriğinde konu geçen dersler "(Bologna bilgi paketine göre)" notuyla listeleniyor. Her dersin yanında yarıyılı, türü, AKTS'si ve ders programına göre bu dönem kimin verdiği yazıyor.

İkinci başlık gerçek ders içerikleriyle tek tek kontrol edildi. İçeriği bütün alanları sayan dersler (İşletmede Mesleki Eğitim, Bilgisayar Bilimlerine Giriş, Mesleki İngilizce, Bitirme Ödevi) ikinci başlığa alınmıyor. "Programlama", "Matematik" gibi geniş konularda ikinci başlık kapalı.

#### Hoca yayınları

Yayın listeleri uzun olduğu için (bir hocada 109 yayın) cevabı kod yazıyor (`rag/publications.ts`).

* Soruda yayın ifadesi (yayın, makale, bildiri, kitap, eser) ve bir hocanın soyadı birlikte geçmeli. Aynı soyadlı iki kişi varsa ad da aranıyor.
* Başlıkta türlere göre toplam sayılar yazılıyor (ör. "57 makale, 43 bildiri, 9 kitap").
* Konu yoksa en yeni 10 yayın, konu varsa başlığında konu geçen yayınlar en yeniden eskiye, en fazla 15 tane listeleniyor.
* Konu sözlükte yoksa sorudaki diğer kelimeler başlıklarda aranıyor.
* Kaynak olarak hocanın AVESİS yayın listesi sayfası gösteriliyor.

"Güvenlik" araması, İş Sağlığı ve Güvenliği konulu bir kitabı siber güvenlik sayıyordu. Yayın ifadesinde "sağlığı ve güvenliği" kalıbı hariç tutuldu.

#### Ders yükü

"Bir dönemde en fazla kaç AKTS ders alabilirim?" sorusunda model "en fazla 30 AKTS" yazıyordu. Yönetmelik incelendi:

| Madde | İçerik                                                                                                                                   |
| ----- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| 25    | Müfredatta bir yarıyılın ders yükü 30 AKTS'den **az olamaz** (programın alt sınırı)                                                      |
| 26    | Öğrenci haftada **en fazla 36 saat** ders alabilir (ortak zorunlu dersler hariç). Asıl üst sınır budur                                   |
| 28    | Üst yarıyıldan ders alma koşulları: başarısız ders olmaması, ağırlıklı ortalamanın 3,00 üstünde olması, danışman ve yönetim kurulu onayı |

Yönetmelikte AKTS cinsinden bir üst sınır yok. Model Madde 25'teki alt sınırı tersine çevirmişti. Önce terimler sözlüğüne açıklama eklendi ama model yine "30 AKTS"de ısrar etti.

| Seçenek                                   | Artı                                                      | Eksi                                               |
| ----------------------------------------- | --------------------------------------------------------- | -------------------------------------------------- |
| A. Bu soruda Madde 25'i modelden gizlemek | Cevabı model yazmaya devam eder                           | Garanti yok, başka belgelerde de "30 AKTS" geçiyor |
| B. Cevabı kodun yazması                   | Her zaman doğru ve anında, diğer kod cevaplarıyla tutarlı | Yönetmelik değişirse metin elle güncellenir        |

B seçildi (`rag/courseLoad.ts`). Soruda "en fazla / maksimum / azami / sınır" ile "ders / AKTS / kredi" ve bir alma fiili ya da doğrudan "ders yükü" geçiyorsa cevap üç maddeye dayanan sabit bir metin olarak veriliyor. "En fazla kaç saat devamsızlık", "Mezuniyet için kaç AKTS", "Bir derste en fazla kaç kişi" gibi sorular bu yola girmiyor.

### Kapsam Sınırı

Öğrenci hocalar ya da dersler hakkında değerlendirme isteyebilir ("Hoca iyi mi?", "Veri Yapıları zor mu?"). Modelin bu sorulara kaynaklardan yorum uydurması hem yanlış hem uygunsuz olur. İki katman eklendi:

* **Prompt'un 8. kuralı:** Hoca, ders ve bölüm hakkında yorum, değerlendirme ya da karşılaştırma yapma. Genel kültür, kod yazma ve ödev gibi bölümle ilgisiz sorularda sadece "bulunamadı" cümlesini yaz.
* **Kod tarafında koruma:** Soruda hoca/ders/bölüm kelimesi ile bir değerlendirme ifadesi ("iyi mi", "zor mu", "daha iyi", "not kırıyor mu", "tavsiye eder misin") birlikte geçiyorsa model hiç çağrılmıyor. Öğrenciye kişisel değerlendirme yapılamadığı, dersin içeriğini, kimin verdiğini ya da ön şartlarını sorabileceği ve danışmanına danışabileceği söyleniyor.

İfade listesinin yanlış alarm vermediği denendi: "Bütünlemeye girersem geçer miyim?" ve "Staj için tavsiye mektubu gerekiyor mu?" normal cevaplanıyor.

### Devam Sorularındaki İyileştirmeler

Arayüzden yapılan bir testte devam sorularında iki hata görüldü:

| Soru sırası                                                            | Hata                                                                                                   |
| ---------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| "Yapay zekâ alanında çalışan hocalar kimler?" → "Peki görüntü işleme?" | Yeniden yazılan soruda iki konu birden geçti ve yine yapay zekâ listesi geldi                          |
| → "Halil Arslan'ın odası nerede?"                                      | Tek başına anlaşılır olan soru önceki konuya çekildi ve "Halil Arslan'ın çalışma alanları neler?" oldu |

Çözümler:

* Yeniden yazılan soruda birden fazla konu varsa daha özel olan konu seçiliyor (görüntü işleme, yapay zekâdan daha özel).
* Yeniden yazma için bir **anlam kontrolü** (`keepsMeaning`) eklendi. Asıl sorudaki anlamlı kelimelerin hepsi (ekler değişebildiği için ilk 4 harfiyle) yeni soruda geçmiyorsa yeniden yazılan soru atılıyor ve öğrencinin kendi sorusu kullanılıyor. "peki", "onun", "neler" gibi konu taşımayan kelimeler bu kontrole katılmıyor.
* Yeniden yazma prompt'una, takip sorularında son geçen ders ya da konuyu ekleme kuralı eklendi.

Düzeltmeden sonra dört soruluk zincir doğru cevaplandı: yapay zekâ 9 hoca → görüntü işleme 4 hoca → Halil Arslan'ın odası BM215 → "Onun hangi dersleri var?" BİL303 ve BİL419S.

### JSON Dosyalarının Yeniden Başlatmadan Okunması

Kodun kullandığı dört JSON dosyası ortak bir `JsonFile` sınıfıyla okunuyor (`rag/jsonFile.ts`). Sınıf her okumada dosyanın değişme zamanına bakıyor. Dosya değişmişse yeniden okuyor, bozuksa eski veriyi kullanmaya devam ediyor. Böylece `npm run crawl` sonrası sunucuyu yeniden başlatmak gerekmiyor. Bu, arayüzde denendi: dergi adlarındaki hata düzeltilip crawl yeniden çalıştırıldığında yeni veri sunucu kapanmadan görüldü.

### Kontrol

Aşağıdaki soruları arayüzden sorun. Her biri farklı bir yoldan geçer:

| Soru                                                                                                     | Geçtiği yol                                      | Beklenen                                    |
| -------------------------------------------------------------------------------------------------------- | ------------------------------------------------ | ------------------------------------------- |
| Staj kaç iş günü?                                                                                        | Düzey 1: hibrit arama → model                    | Kaynaklı kısa cevap                         |
| CC ile dersi geçer miyim?                                                                                | Düzey 1, tam metin araması sayesinde doğru madde | Yönetmelik maddesine dayanan cevap          |
| Salı 10:00'da hangi ders var?                                                                            | Düzey 2: ders programı süzme                     | O saatteki dersler, derslikleriyle          |
| Veri Yapıları dersi nerede yapılıyor?                                                                    | Düzey 2: dersin yeri                             | Dersin saatleri ve derslikleri              |
| Final sınavları ne zaman?                                                                                | Düzey 2: takvim                                  | Mühendislik Fakültesi takvimindeki tarihler |
| Yapay zekâ alanında çalışan hocalar kimler?                                                              | Düzey 3: alan                                    | Hoca listesi, cevap milisaniyeler içinde    |
| Yapay zekâ dersleri hangileri?                                                                           | Düzey 3: ders listesi                            | Adına ve içeriğine göre iki başlıklı liste  |
| Kemal Adem hocanın yayınları neler?                                                                      | Düzey 3: yayınlar                                | Türlere göre sayılar ve en yeni 10 yayın    |
| Bir dönemde en fazla kaç AKTS ders alabilirim?                                                           | Düzey 3: ders yükü                               | Madde 26, 25 ve 28'e dayanan sabit cevap    |
| Hoca iyi mi?                                                                                             | Kapsam sınırı                                    | Sabit "değerlendirme yapamıyorum" cevabı    |
| Python'da liste nasıl sıralanır?                                                                         | Kapsam sınırı (prompt)                           | "Bulunamadı" cevabı                         |
| "Yapay zekâ alanında çalışan hocalar kimler?" → "Peki görüntü işleme?" → "Halil Arslan'ın odası nerede?" | Devam soruları ve anlam kontrolü                 | 9 hoca → 4 hoca → BM215                     |

Bütün testlerin sonuçları Testler ve Değerlendirme bölümündedir.

### Verilen Kararlar

| Karar                        | Seçim                                       | Gerekçe                                                                                     |
| ---------------------------- | ------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Arama                        | Hibrit (vektör + tam metin, RRF)            | Nadir ve belirleyici kelimelerin yakalanması                                                |
| Kelime ağırlığı              | IDF                                         | Yaygın kelimelerin aramayı domine etmemesi                                                  |
| Prompt                       | 8 kural + terimler sözlüğü + bugünün tarihi | Kısa prompt küçük modelde daha iyi çalışıyor                                                |
| Biçim kuralları              | Kodla temizlik                              | Model bu kuralları tutarlı uygulayamıyor                                                    |
| Cevabı kimin yazacağı        | Soru türüne göre üç düzey                   | Her türde modelin test başarısı ölçüldü                                                     |
| Alan, ders, yayın, ders yükü | Cevabı kod yazar                            | Uzun listeler eksik aktarılıyor ve kesiliyordu, ders yükünde model ısrarla yanlış yazıyordu |
| Ders listesi                 | İki başlık (ada göre, içeriğe göre)         | Hem kesin hem geniş sonuç                                                                   |
| Konu sözlüğü                 | Tek dosyada ortak                           | Aynı eş anlamlıların her yerde aynı olması                                                  |
| Kapsam sınırı                | Prompt kuralı + kod koruması                | Yorum uydurmanın önlenmesi                                                                  |
| Yeniden yazma                | Anlam kontrolü                              | Bağımsız soruların bozulmaması                                                              |
| JSON okuma                   | Değişme zamanına göre                       | Crawl sonrası yeniden başlatma gerekmemesi                                                  |

### Karşılaşılan Sorunlar ve Çözümleri

| Sorun                                                                     | Neden                                                                | Çözüm                                                       |
| ------------------------------------------------------------------------- | -------------------------------------------------------------------- | ----------------------------------------------------------- |
| "CC", "devamsızlık" sorularında yanlış belge                              | Sadece vektör araması                                                | Hibrit arama                                                |
| Çift anadal cevabı sadece "\[1]"                                          | Temizlik kodu "bulunamadı" cümlesini silince geriye numara kalıyordu | Gerçek kelime kalmıyorsa cevap "bulunamadı" sayılıyor       |
| "Kaynaklar:" silme ifadesi bir sonraki satırı da siliyordu                | Düzenli ifadede `\s` yeni satırı da kapsıyor                         | `[ \t]` kullanıldı                                          |
| Cevapta Çince karakterler                                                 | Modelin çok dilli eğitimi                                            | Kodla siliniyor                                             |
| "Salı 10:00" yanlış ders                                                  | Model saat aralığı hesaplayamıyor                                    | Ders saatleri kodla süzülüyor                               |
| "salı" kelimesi tanınmıyordu                                              | JavaScript `\b` Türkçe harfleri kelime karakteri saymıyor            | `\p{L}` ile kelime sınırı                                   |
| Perşembe II. öğretimde fazladan ders                                      | Diğer ders programı belgeleri de modele gidiyordu                    | Süzülmüş liste varken diğer program belgeleri gönderilmiyor |
| Takvim sorularında yönetmelik maddeleri                                   | Aynı kelimeler yönetmelikte de geçiyor                               | Takvim soruları kodla tanınıyor                             |
| "Yapay zekâ alanında çalışan hocalar" eksik (5/9)                         | Alan listesi 3 parçaydı, aynı kaynaktan en fazla 2 parça alınıyor    | Liste kodla hazırlanıyor                                    |
| Görüntü işlemede 4 hocadan 2'si, uzun liste yarıda kesildi                | 4B model uzun listeyi aktaramıyor, cevap sınırı 400 token            | Cevabı kod yazıyor                                          |
| AVESİS alan adları eşleşmiyordu ("Sinirsel Ağlar", "Bilgisayar Öğrenimi") | Eş anlamlılar tahmini adlarla yazılmıştı                             | Gerçek veriye göre güncellendi                              |
| "En fazla kaç AKTS" sorusuna "30 AKTS"                                    | Model alt sınırı üst sınır sandı                                     | Cevabı kod yazıyor                                          |
| "Peki görüntü işleme?" yapay zekâ listesini getirdi                       | Yeniden yazılan soruda iki konu vardı                                | Daha özel konu seçiliyor                                    |
| "Halil Arslan'ın odası nerede?" sorusuna alanlar geldi                    | Yeniden yazma soruyu bozdu                                           | Anlam kontrolü                                              |

### Öğrenilen Kavramlar

* **Hibrit arama:** Anlam araması ile kelime aramasının birlikte kullanılması.
* **IDF (ters belge sıklığı):** Az belgede geçen kelimeye daha yüksek ağırlık verilmesi.
* **Reciprocal Rank Fusion:** Farklı ölçekteki puanların yerine sıraların birleştirilmesi.
* **PostgreSQL tam metin araması:** `to_tsvector`, `tsquery` ve dil sözlüğüyle kök eşleştirme.
* **Yapılandırılmış veri ile RAG'in birlikte kullanımı:** Kesin bilgilerin kodla süzülmesi, uzun metinlerin RAG ile aranması.
* **Küçük modelin sınırlarına göre tasarım:** Modelin başarısını ölçüp işi model ile kod arasında bölüştürmek.
* **Unicode düzenli ifadeleri:** `\p{L}` ve `u` bayrağıyla Türkçe harfleri de kapsayan kelime sınırları.
* **Koruma katmanı (guardrail):** Belirli soru türlerinin modele hiç gönderilmemesi.

### Sonraki Bölüm

Bu aşamanın sonunda arama, nadir kelimeleri de yakalayan hibrit bir yapıya geçti. Model artık yalnızca başarılı olduğu işlerde serbestçe cevap yazıyor. Hesap ve süzme gerektiren sorularda kesin bilgiyi kod hazırlıyor, uzun listelerde ve modelin ısrarla yanlış yazdığı sorularda cevabı doğrudan kod yazıyor. Hocalar ve dersler hakkındaki değerlendirme soruları ise modele hiç ulaşmıyor. Arayüzün Yenilenmesi bölümünde arayüzün son hâli anlatılıyor.
