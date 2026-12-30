# Testler ve Değerlendirme

Bu bölümde projenin nasıl test edildiği, test sonuçları ve kabul edilen model sınırları verilmektedir. Projeyi kendiniz kurduysanız aynı yöntemle kendi sonuçlarınızı bu tablolarla karşılaştırabilirsiniz. Geliştirme sırasında her değişiklikten sonra ilgili soru grubu yeniden soruldu ve değişikliğin önceki doğru cevapları bozup bozmadığı kontrol edildi.

### Test Yöntemi

Testler iki şekilde yapılır.

1. Toplu sorular terminalden

Bir soru grubunu `ask.ts` betiğiyle sırayla sorup çıktıları dosyaya yazın (`backend/` klasöründe):

```powershell
npm run ask -- "Bütünleme sınavına kimler girebilir?" | Out-File -Append -Encoding utf8 test-sonuclari.txt
```

Çıktıda cevabın yanında kaynaklar, mesafeler, arama ve cevap süreleri de yazıyor. Böylece hatalı bir cevabın arama hatası mı yoksa model hatası mı olduğu ayırt edilebilir: doğru belge kaynaklarda yoksa sorun aramadadır, varsa modeldedir.

2. Arayüzden

Devam soruları, sohbet geçmişi, kaynak kartçıkları ve kodla yazılan cevaplar arayüzden denenir.

Her kod değişikliğinden sonra tip kontrolünü çalıştırın:

```powershell
npm run typecheck
```

Cevaplar kaynak belgelerle karşılaştırılarak doğru, kısmen doğru ya da yanlış olarak değerlendirilir.

### Geliştirme Sırasındaki Sonuçlar

| Test turu                              | Soru | Sonuç                                                                                                                                  |
| -------------------------------------- | ---- | -------------------------------------------------------------------------------------------------------------------------------------- |
| Önceki aşamaların soruları (regresyon) | 21   | 14 doğru, 5 kısmen, 2 yanlış. İki yanlış ("Bölümde hangi hocalar var?" ve çift anadal) düzeltildi                                      |
| Yeni konular                           | 24   | 15 doğru. Bölüm sekreteri, "Salı 10:00" ve Çince karakter sorunları düzeltildi                                                         |
| Ders programı yönlendirmesi            | 5    | 5/5 (düzeltmeden sonra)                                                                                                                |
| Akademik takvim                        | 8    | 8/8                                                                                                                                    |
| AVESİS ve hoca kartı                   | 7    | Oda, verdiği dersler, hoca listesi doğru. Alan ve yayın soruları HTTP 500 hatası düzeltildikten sonra 3/3                              |
| Alana göre hoca (model yazarken)       | 7    | Görüntü işlemede 4 hocadan 2'si yazıldı, 14 hocalık liste yarıda kesildi                                                               |
| Alana göre hoca (kod yazarken)         | 6    | 6/6. Yapay zekâ 9, görüntü işleme 4, siber güvenlik 3, tüm alanlar 14 hoca. Süre 7-25 sn'den 7-9 ms'ye indi                            |
| Konuya göre ders                       | 5    | 5/5. Yapay zekâ (adına göre 3 + içerikte geçen 3 ders), siber güvenlik (1 + 1), programlama (8 ders)                                   |
| Hoca yayınları                         | 5    | 5/5. Kemal Adem (57 makale, 43 bildiri, 9 kitap), Takcı yapay zekâ (29 yayından 15'i gösterildi), takip sorusu yeniden yazılarak doğru |
| Konum                                  | 6    | Düzeltmeden sonra 6/6. Oda, derslik katı, Fakülte Lab ve bölümün binası doğru                                                          |
| Kapsam sınırı                          | 6    | 6/6. Değerlendirme soruları sabit cevap aldı, "tavsiye mektubu" ve konum soruları etkilenmedi                                          |
| Ders yükü                              | 4    | Sözlük notuyla 1/2, kodla cevaptan sonra 4/4                                                                                           |
| Hazırlık                               | 3    | 2/3. "Zorunlu mu?" ve "Var mı?" doğru, muafiyet sınavı tarihi verilmedi                                                                |
| Devam soruları (arayüz)                | 4    | Düzeltmeden sonra 4/4                                                                                                                  |
| Arayüz adımları                        | —    | Kaynak süzme, sohbet geçmişi, kartlar, kenar çubuğu, sunucu durumu elle test edildi, hata yok                                          |

### Kabul Edilen Model Sınırları

Aşağıdaki hatalar kodla çözülmedi. Kritik olmadıkları için model sınırı olarak kayda alındı.

| Soru                               | Gözlem                                                                                       |
| ---------------------------------- | -------------------------------------------------------------------------------------------- |
| Hazırlık muafiyet sınavı ne zaman? | Takvim belgesi en başta olduğu hâlde model tarihi vermedi, başka bir satıra tutundu          |
| Veri Yapıları dersi nerede?        | Cevap doğru, ama model iki ders saatini ve iki dersliği tek cümlede birleştirdi              |
| Burs var mı?                       | Bilgi doğru ve kaynakta geçiyor. KYK'nın bağlantısı cevapta yazılmadı, kaynak sayfada mevcut |

Daha önce model sınırı sayılan ders yükü, "hazırlık zorunlu mu", "yapay zekâ dersleri" ve CC soruları bu aşamada çözüldü.

### Performans

| Soru türü                                             | Süre (prizde, "En iyi performans" modunda) |
| ----------------------------------------------------- | ------------------------------------------ |
| Kodla yazılan cevaplar (alan, ders, yayın, ders yükü) | Milisaniyeler                              |
| Model cevabı, tek soru                                | Yaklaşık 4 sn                              |
| Model cevabı, devam sorusu                            | Yaklaşık 9 sn                              |

Sürenin büyük kısmı modelin cevabı üretmesinde geçiyor. Pildeyken cevaplar 3-5 kat yavaşlıyor (bkz. Veri Toplama (Crawler), Cevap Süresi Analizi). Sizin sonuçlarınız donanımınıza göre farklı olabilir.

### Değerlendirmeden Çıkan Dersler

* **Hatanın kaynağını ayırmak:** Kaynak listesine bakmak, bir hatanın aramadan mı yoksa modelden mi geldiğini gösterdi. Arama hataları kaynak ve arama değişiklikleriyle, model hataları kodla yönlendirmeyle çözüldü.
* **Prompt'a kural eklemenin sınırı:** Ders yükü ve alan listesi sorularında prompt'a ve sözlüğe eklenen açıklamalar sonucu değiştirmedi. Küçük modelde kural sayısını artırmak yerine işi koda vermek daha güvenilir oldu.
* **Regresyon testi:** Yeni bir kural eklendiğinde önceki doğru cevapların bozulmadığı her seferinde kontrol edildi. Örneğin kapsam sınırının "tavsiye mektubu" sorusunu engellemediği bu sayede görüldü.
