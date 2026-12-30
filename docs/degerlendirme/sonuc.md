# Sonuç

Bu bölümde proje sonunda ortaya çıkan sistem, önemli tasarım kararları, sistemin bilinen sınırlamaları ve ileride yapılabilecek çalışmalar özetlenmektedir. Projeyi geliştirmeye devam etmek isterseniz "Gelecekte Yapılabilecekler" tablosu iyi bir başlangıç noktasıdır.

***

### 1. Ortaya Çıkan Sistem

Proje sonunda, bölümün ve üniversitenin resmî kaynaklarına dayanarak öğrenci sorularını cevaplayan ve tamamen yerelde çalışan bir RAG sistemi geliştirildi.

| Özellik              | Açıklama                                                                                                                                                                |
| -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Kaynağa dayalı cevap | Cevaplar sadece indekslenen belgelerden üretiliyor. Cevapta kullanılan kaynaklar tıklanabilir kartçıklar olarak gösteriliyor                                            |
| Bilgi uydurmama      | Hiçbir parça ilgili değilse model çağrılmadan "bulunamadı" cevabı veriliyor. Uzun listeleri ve modelin ısrarla yanlış yazdığı soruları kod cevaplıyor                   |
| Güncel veri          | Bölüm sitesi, Bologna, ders programı, yönetmelik, akademik takvim, AVESİS ve Yabancı Diller Yüksekokulu tek komutla (`npm run crawl`) taranıyor. İndekste 240 belge var |
| Ders bilgileri       | 8 yarıyıllık ders planı, 68 dersin içeriği, dönemin ders programı ve derslikleri, konuya göre ders listesi                                                              |
| Öğretim elemanları   | İletişim, oda ve kat, araştırma alanları, bu dönem verdiği dersler ve 601 yayın. Alana göre hoca listesi                                                                |
| Yönetmelik ve takvim | 59 yönetmelik maddesi ve akademik takvim. Ders yükü sorusunun cevabı yönetmelik maddelerine dayanarak kodla yazılıyor                                                   |
| Kampüs yaşamı        | Yurtlar, burslar, öğrenci toplulukları, sağlık ve engelli öğrenci hizmetleri, hazırlık, değişim programları                                                             |
| Konum                | Bölümün binası, derslik, laboratuvar ve ofis katları. Resmî olmayan bilgi belgede ayrıca işaretli                                                                       |
| Kapsam sınırı        | Hocalar ve dersler hakkında değerlendirme yapılmıyor, bölüm dışı sorular cevaplanmıyor                                                                                  |
| Devam soruları       | "Peki görüntü işleme?" gibi sorular önceki mesajlara bakılarak bağımsız bir soruya çevriliyor. Anlam kontrolü bağımsız soruların bozulmasını önlüyor                    |
| Web arayüzü          | Geçmiş sohbetler, karşılama kartları, kaynak kartçıkları, kopyala ve tekrar dene, sunucu durumu, kullanıcı rehberi, mobil yerleşim                                      |
| Gizlilik             | Dil modeli, embedding modeli ve veritabanı bilgisayarın kendisinde çalışıyor. Sohbetler sadece tarayıcıda saklanıyor                                                    |

**Performans (prizde, "En iyi performans" modunda):** Model cevabı tek soruda yaklaşık 4 sn, devam sorusunda yaklaşık 9 sn sürüyor. Kodla yazılan cevaplar milisaniyeler içinde geliyor.

***

### 2. Önemli Tasarım Kararları

| Karar                                            | Gerekçe                                                                                                                                                                  |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Fine-tuning yerine RAG                           | Bilgi değiştiğinde modeli yeniden eğitmek gerekmiyor. Cevapların kaynağı gösterilebiliyor ve kontrol edilebiliyor                                                        |
| Yerel modeller (Ollama, Qwen3)                   | Kullanım sınırı yok ve veriler bilgisayarda kalıyor                                                                                                                      |
| Talimat önekli sorgu embedding'i                 | Kısa soru ile uzun resmî metin arasındaki farkı dengelemek                                                                                                               |
| pgvector ve PostgreSQL tam metin araması         | Vektör ve kelime aramasının aynı veritabanında, tek sorguda yapılması                                                                                                    |
| Hibrit arama (RRF)                               | Vektör araması nadir ve belirleyici kelimeleri kaçırıyordu                                                                                                               |
| Kısa prompt                                      | Denemelerde küçük modelin kural sayısı arttıkça kurallara daha az uyduğu görüldü                                                                                         |
| Üç cevap düzeyi                                  | Her soru türünde modelin başarısı ölçüldü. Model başarılıysa model, hesap ve süzme gerekiyorsa kod destekli model, uzun liste ya da ısrarlı hata varsa kod cevap veriyor |
| Yapılandırılmış veri (JSON)                      | Ders saati, alan, ders kataloğu ve yayın gibi kesin bilgilerin kodla süzülebilmesi                                                                                       |
| Yönetmeliğin madde madde bölünmesi               | Doğru maddenin bulunabilmesi                                                                                                                                             |
| Hoca kartı                                       | Üç kaynakta dağınık duran bilgilerin tek belgede birleştirilmesi                                                                                                         |
| Bölüm sitesinin JSON API'si                      | Site tek sayfalık bir uygulama olduğu için HTML yerine temiz veriyi doğrudan almak                                                                                       |
| Sadece herkese açık sayfalar, robots.txt'ye uyum | Bir kullanıcının şifresiyle tarama yapmak güvenlik ve yasal açıdan uygun değil                                                                                           |
| Transaction ile yeniden indeksleme               | İndeksin yarım kalmaması                                                                                                                                                 |
| Sohbetlerin tarayıcıda saklanması                | Sunucu ve veritabanı değişmeden kalıcı geçmiş, verinin cihazda kalması                                                                                                   |

***

### 3. Bilinen Sınırlamalar

| Sınırlama                     | Açıklama                                                                                                                                                                                                 |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Küçük modelin sınırları       | 4B parametreli model birden fazla parçadaki bilgiyi birleştirmekte ve çok sayıda kurala uymakta zorlanıyor. Bazı cevaplarda bilgi kaynakta olduğu hâlde verilmiyor (ör. hazırlık muafiyet sınavı tarihi) |
| Kodla yazılan cevaplar        | Ders yükü cevabı sabit bir metin. Yönetmelik değişirse elle güncellenmesi gerekiyor                                                                                                                      |
| Elle yazılan bilgiler         | Bölümün derslik ve ofis katları resmî bir sayfada yok, bölümden alındı. Değişirse elle güncellenmesi gerekiyor                                                                                           |
| Yönetmelik PDF'i              | Yönetmelik yerel bir PDF'ten okunuyor. Yönetmelik değişirse yeni PDF'in elle konması gerekiyor                                                                                                           |
| Siteye bağımlılık             | Bölüm sitesinin API'si, Bologna'nın form yapısı, takvim ve AVESİS sayfaları değişirse crawler'ın da güncellenmesi gerekir. Güncelleme için `npm run crawl` komutunun elle çalıştırılması gerekiyor       |
| Bologna içeriğinin güncelliği | Bazı sayfalar eski, beş dersin bilgi paketi boş. Kaynak kitaplar "güncel olmayabilir" notuyla veriliyor                                                                                                  |
| Yayın araması                 | Sadece yayın başlıklarında yapılıyor, özetler alınmadı                                                                                                                                                   |
| Kapsam dışı konular           | Geçme oranları, geçmiş sınavlar, mezunların gittiği yerler, kampüs içi yol tarifi ve kariyer tavsiyeleri resmî bir kaynağı olmadığı için cevaplanmıyor                                                   |
| Sohbet geçmişi                | Sadece kullanılan tarayıcıda duruyor, tarayıcı verisi silinirse kayboluyor                                                                                                                               |
| Donanım                       | İki model 4 GB ekran kartı belleğine birlikte sığmadığı için sohbet modelinin bir kısmı işlemcide çalışıyor. Pildeyken cevaplar 3-5 kat yavaşlıyor                                                       |

***

### 4. Gelecekte Yapılabilecekler

| Çalışma                                                                                                | Katkısı                                                                                                      |
| ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------ |
| Burs, yurt ve çift anadal yönergelerinin, AVESİS proje sayfalarının ve kütüphane kataloğunun eklenmesi | Bu konulardaki soruların ayrıntılı cevaplanabilmesi                                                          |
| Öğrenci sistemleri (OBS, LMS, e-posta, eduroam) ve ders kaydı rehberleri                               | Sisteme giriş sorularının cevaplanabilmesi                                                                   |
| Yemekhane menüsünün günlük olarak çekilmesi                                                            | Her gün değişen menünün sorulabilmesi                                                                        |
| Daha geniş bir test seti ve otomatik regresyon testi                                                   | Değişikliklerin etkisinin her seferinde ölçülmesi                                                            |
| Yeniden sıralama (reranking)                                                                           | Arama sonuçlarının daha isabetli sıralanması                                                                 |
| Daha büyük bir model ya da daha güçlü donanım                                                          | Bilgileri birleştirme ve kurallara uyma becerisinin artması, kodla yazılan cevaplara olan ihtiyacın azalması |
| Cevaplar için beğen / beğenme geri bildirimi ve cevaplanamayan soruların kaydı                         | Eksik bilgilerin ve kötü cevapların bulunması                                                                |
| Değişiklik tespiti ve zamanlanmış tarama (ör. haftalık)                                                | Kaynaklardaki güncellemelerin chatbot'a kendiliğinden yansıması                                              |
| Cevapların akarak gelmesi (streaming) ve sunucuya kurulum                                              | Daha iyi bir kullanıcı deneyimi ve gerçek kullanım                                                           |
