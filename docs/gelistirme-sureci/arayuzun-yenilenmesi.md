# 🎨 Arayüzün Yenilenmesi

Bu bölümde sohbet arayüzünün son hâli ve backend kodunun sadeleştirilmesi anlatılmaktadır. Sohbet Arayüzü aşamasında yapılan ekranda tek bir sohbet vardı ve sayfa yenilendiğinde sohbet kayboluyordu. Kaynaklar da cevabın altında alt alta, cevapta kullanılıp kullanılmadığına bakılmadan listeleniyordu.

Bu bölümün hedefleri:

1. Geçmiş sohbetlerin sol kenar çubuğunda listelendiği, tanıdık sohbet uygulamalarına benzeyen bir yerleşime geçmek
2. Sohbetlerin sayfa yenilendiğinde kaybolmaması
3. Kaynakların cevapta atıf yapılan numaralara göre süzülmesi ve daha okunaklı gösterilmesi
4. Sunucunun çalışıp çalışmadığını ve hataları kullanıcıya açıkça göstermek
5. Dar ekranlarda (telefon) kullanılabilir bir yerleşim

Backend'e yeni bir uç nokta eklenmedi. Arayüz mevcut `POST /api/chat` ve `GET /api/health` adresleriyle çalışıyor.

> **Bu bölümde ne yapacaksınız?** Sohbet Arayüzü bölümünde depodaki `chat/`, `sidebar/` klasörlerini ve `styles.scss` dosyasını kopyaladıysanız arayüzün son hâli zaten elinizde. Bu bölümde o dosyalardaki özelliklerin nasıl çalıştığını öğrenecek ve her birini test edeceksiniz. Dosyaları henüz kopyalamadıysanız şimdi kopyalayın: [`app/chat/`](../../frontend/src/app/chat), [`app/sidebar/`](../../frontend/src/app/sidebar), [`styles.scss`](https://github.com/AlimenurAkoz/cu-ceng-chatbot/blob/main/frontend/src/styles.scss).

### Tasarım Kararları

Tasarım, örnek bir görsele göre planlandı. Başlangıçta şu sorular karara bağlandı:

| Soru                             | Karar                            | Gerekçe                                                                               |
| -------------------------------- | -------------------------------- | ------------------------------------------------------------------------------------- |
| Profil ya da giriş eklenmeli mi? | Hayır                            | Uygulama tek kullanıcılı ve yerelde çalışıyor, kişisel veri tutulmaması tercih edildi |
| Tema                             | Mevcut lacivertin bir tık koyusu | Koyu tema                                                                             |
| Kaynak gösterimi                 | Alt alta liste yerine kartçıklar | Daha kompakt ve okunaklı                                                              |
| Kaynak süzme nerede yapılmalı?   | Arayüzde                         | Backend değişmeden yapılabiliyor                                                      |

Sohbetlerin nerede saklanacağı için iki seçenek karşılaştırıldı:

| Seçenek                                                    | Artı                                                              | Eksi                                                          |
| ---------------------------------------------------------- | ----------------------------------------------------------------- | ------------------------------------------------------------- |
| A. Tarayıcıda (localStorage)                               | Backend ve veritabanı değişmez, veri kullanıcının cihazında kalır | Başka tarayıcıda görünmez, tarayıcı verisi silinirse kaybolur |
| B. Veritabanında (`conversations` ve `messages` tabloları) | Cihazdan bağımsız                                                 | Yeni tablolar, API adresleri ve kullanıcı kimliği gerekir     |

A seçildi. Sohbet Arayüzü aşamasında planlanıp uygulanmayan veritabanı tasarımına bu yüzden gerek kalmadı.

Çalışma dört adıma bölündü. Bir hata çıktığında hangi adımdan geldiği anlaşılabilsin diye her adım ayrı test edildi ve ayrı commit olarak kaydedildi.

### Adım 1: Sohbet Geçmişi ve Kenar Çubuğu

#### Dosyalar

| Dosya                                                                                                                                          | Görevi                                                                     |
| ---------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------- |
| `chat/chat.models.ts`                                                                                                                          | `ChatMessage`, `Conversation` ve `ShownSource` tipleri ile sınır sabitleri |
| [`chat/conversation.store.ts`](https://github.com/AlimenurAkoz/cu-ceng-chatbot/blob/main/frontend/src/app/chat/conversation.store.ts) (yeni)   | Sohbet listesinin tutulması ve tarayıcıya kaydedilmesi                     |
| [`sidebar/sidebar.ts`](https://github.com/AlimenurAkoz/cu-ceng-chatbot/blob/main/frontend/src/app/sidebar/sidebar.ts), `.html`, `.scss` (yeni) | Kenar çubuğu bileşeni                                                      |
| [`chat/chat.ts`](https://github.com/AlimenurAkoz/cu-ceng-chatbot/blob/main/frontend/src/app/chat/chat.ts), `.html`, `.scss`                    | Sohbet ekranı ve sayfa yerleşimi                                           |

Kenar çubuğu bileşenini kendiniz oluşturmak isterseniz Angular CLI'yi kullanın (`frontend/` klasöründe):

```powershell
ng generate component sidebar
```

#### Sohbetlerin saklanması

`ConversationStore` bir Angular servisi. Sohbet listesini bir signal içinde tutuyor ve liste her değiştiğinde bir `effect` ile tarayıcıya yazıyor:

```ts
const STORAGE_KEY = 'ceng-asistan.sohbetler.v1';
const MAX_CONVERSATIONS = 50;

constructor() {
  effect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.list()));
    } catch {
      // Depolama dolu ya da kapalı: sohbet bu oturumda yine çalışır
    }
  });
}
```

* Anahtardaki `v1` eki, veri biçimi ileride değişirse eski kayıtların ayırt edilebilmesi için.
* En fazla 50 sohbet tutuluyor. Sohbetin başlığı ilk sorudan alınıyor, 40 karakterden uzunsa kısaltılıyor.
* Sohbet ilk mesaj gönderildiğinde oluşturuluyor ve kimliği `crypto.randomUUID()` ile üretiliyor.
* Kayıt bozuksa ya da okunamıyorsa boş listeyle başlanıyor.
* Sohbetler son güncellenme zamanına göre sıralanıyor (`computed`). Frontend'in TypeScript hedefi ES2022 olduğu için `toSorted` yerine `[...liste].sort()` kullanıldı.

#### Kenar çubuğu

* Üstte logo ve "Yeni Sohbet" düğmesi
* Sohbet başlıklarında ve mesajlarda arama
* Sohbetlerin Bugün, Dün, Son 7 gün ve Daha eski olarak gruplanması
* Fareyle üzerine gelinince görünen silme düğmesi

Kenar çubuğu sohbet ekranından `busy` girdisini (`input()`) alıyor ve bir sohbet seçildiğinde `picked` olayını (`output()`) gönderiyor. Cevap beklenirken yeni sohbet, sohbet seçme ve silme düğmeleri kilitleniyor. Cevap ayrıca isteğin gönderildiği sohbetin kimliğiyle o sohbete yazılıyor.

#### Kaynakların süzülmesi

Model, prompt'taki kural gereği cevapta yalnızca kullandığı kaynaklara `[1]`, `[2]` gibi numaralar veriyor. `shownSources` fonksiyonu cevaptaki numaraları buluyor ve yalnızca bu kaynakları numaralarıyla gösteriyor. Cevapta hiç numara yoksa (kodla yazılan cevaplarda olduğu gibi) bütün kaynaklar numarasız gösteriliyor. Aynı adres birden fazla geliyorsa tek kartçık oluyor.

### Adım 2: Karşılama Ekranı ve Yerleşim

#### Karşılama ekranı

Henüz mesaj yokken bir karşılama metni ve dört kategori kartı gösteriliyor. Her kart, cevabı test edilmiş bir örnek soruyu gönderiyor:

| Kart                        | Örnek soru                                  |
| --------------------------- | ------------------------------------------- |
| Ders Programı ve Derslikler | Veri Yapıları dersi nerede yapılıyor?       |
| Dersler ve Hocalar          | Yapay zekâ alanında çalışan hocalar kimler? |
| Staj ve Yönetmelik          | Staj kaç iş günü?                           |
| Hazırlık ve Kampüs          | Bilgisayar mühendisliğinde hazırlık var mı? |

#### Yerleşim düzeltmeleri

İlk denemede kaydırma çubuğunun göze batan beyaz bir görünümde olduğu ve ekran daraltıldığında kenar çubuğunun kaybolmadığı görüldü. Kenar çubuğuna açılıp kapanma ve genişlik ayarı da eklendi.

| Değişiklik      | Açıklama                                                                                                                                                    |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Kaydırma çubuğu | İnce ve koyu temaya uygun stil (`styles.scss`)                                                                                                              |
| Kaydırma alanı  | Mesajlar 860 px genişlikte ortalanıyor, kaydırma çubuğu ise ekranın sağ kenarında                                                                           |
| Açılıp kapanma  | Başlıktaki düğmeyle kenar çubuğu gizleniyor ya da gösteriliyor                                                                                              |
| Genişlik        | Kenar çubuğunun sağ kenarı sürüklenerek 200-420 px arasında ayarlanıyor. Çift tıklama varsayılan genişliğe (270 px) döndürüyor. Durum tarayıcıda saklanıyor |
| Mobil           | 768 px'ten dar ekranlarda kenar çubuğu, arkası karartılmış bir çekmeceye dönüşüyor ve bir sohbet seçilince kapanıyor                                        |

Ekran genişliği `matchMedia('(max-width: 768px)')` ile izleniyor. Sürükleme sırasında fare kenar çubuğunun dışına çıksa da hareketin alınması için pointer capture kullanılıyor.

### Adım 3: Kaynak Kartçıkları ve Mesaj İşlemleri

| Özellik            | Açıklama                                                                                                                      |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------- |
| Kaynak kartçıkları | "Kaynaklar" başlığı altında numara, belge başlığı ve site adıyla yan yana kartçıklar. Her kartçık kaynağı yeni sekmede açıyor |
| Kopyala            | Cevap metni panoya kopyalanıyor, düğme 1,5 saniye "Kopyalandı" gösteriyor                                                     |
| Tekrar dene        | Hata mesajı siliniyor ve aynı soru önceki geçmişle yeniden gönderiliyor                                                       |

### Adım 4: Sunucu Durumu, Rehber ve Ayarlar

#### Sunucu durumu

Başlıkta sunucunun durumunu gösteren bir gösterge var: kontrol ediliyor, çevrimiçi ya da çevrimdışı. `ChatService` içine sağlık kontrolü eklendi:

```ts
health(): Observable<{ status: string }> {
  return this.http.get<{ status: string }>(this.healthUrl).pipe(timeout(HEALTH_TIMEOUT_MS));
}
```

Kontrol sayfa açıldığında, 30 saniyede bir ve her hatadan sonra 5 saniyelik zaman aşımıyla yapılıyor. Başarılı bir cevap geldiğinde durum çevrimiçi yapılıyor. Böylece backend kapalıysa kullanıcı soru sormadan önce bunu görüyor.

#### Kullanıcı rehberi ve ayarlar

Kenar çubuğunun altındaki iki düğme, tarayıcının yerel `<dialog>` öğesiyle (`showModal`) pencere açıyor. Ek bir kütüphane gerekmiyor.

| Pencere           | İçerik                                                                                                                   |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------ |
| Kullanıcı Rehberi | Neler sorulabileceği, cevapların nasıl üretildiği, sınırlar ve gizlilik ("Sohbet geçmişi sadece bu tarayıcıda saklanır") |
| Ayarlar           | Kayıtlı sohbet sayısı ve "Tüm sohbetleri sil" düğmesi. Düğme ilk tıklamada onay istiyor, ikinci tıklamada siliyor        |

### Kodun Sadeleştirilmesi

Backend kodunda zamanla çok sayıda yorum satırı birikmişti. Şu kurala karar verildi: sadece bir işlemi açıklayan önemli yerler, tek satırlık `//` yorumu olarak kalacak.

* 161 yorum silindi: bütün `/** */` açıklama blokları, alan açıklamaları ve tekrar eden yorumlar.
* 60 önemli yorum tek satırlık `//` yorumu olarak bırakıldı.

Silme işi elle değil, TypeScript'in kendi ayrıştırıcısını kullanan bir betikle yapıldı. Depodaki kod bu sadeleştirilmiş hâldir; sizin ayrıca bir şey yapmanız gerekmez. Basit bir metin araması, adreslerdeki `//` işaretlerini (`https://...`) ve düzenli ifadeleri de yorum sanabilirdi. Ayrıştırıcı yorumları kodun gerçek yapısından tanıdığı için kodun kendisi değişmedi. Bu üç kontrolle doğrulandı:

```powershell
npm run typecheck
git diff --stat
git diff
```

`git diff` çıktısında yalnızca yorum satırlarının değiştiği görüldü, ardından arayüzden sorular soruldu. Yeni yazılan arayüz dosyaları da aynı kurala göre yazıldı.

### Kontrol

Arayüzü ve backend'i birlikte çalıştırın ve aşağıdaki davranışları tek tek deneyin.

| Test                   | Beklenen                                                                                 | Sonuç |
| ---------------------- | ---------------------------------------------------------------------------------------- | ----- |
| Kaynak süzme           | Cevapta yalnızca \[2] varsa tek kartçık, alan sorusunda numarasız bütün kaynaklar        | ✅     |
| Sohbet geçmişi         | Sayfa yenilenince sohbetler kalıyor, yeni sohbet ve silme çalışıyor                      | ✅     |
| Cevap beklerken        | Kenar çubuğu düğmeleri kilitli, cevap kendi sohbetine yazılıyor                          | ✅     |
| Kategori kartları      | Soru gönderiliyor, karşılama ekranı kayboluyor                                           | ✅     |
| Kenar çubuğu           | Açılıp kapanıyor, sürüklenerek genişliyor, çift tıklamayla sıfırlanıyor, mobilde çekmece | ✅     |
| Kopyala ve Tekrar dene | Metin kopyalanıyor, hatadan sonra soru yeniden gönderiliyor                              | ✅     |
| Sunucu durumu          | Backend kapatılınca çevrimdışı, açılınca çevrimiçi                                       | ✅     |
| Rehber ve ayarlar      | Pencereler açılıyor, iki adımlı silme çalışıyor                                          | ✅     |
| Kod sadeleştirme       | Tip kontrolü hatasız, diff'te yalnızca yorumlar, arayüz çalışıyor                        | ✅     |

### Verilen Kararlar

| Karar            | Seçim                                    | Gerekçe                                                         |
| ---------------- | ---------------------------------------- | --------------------------------------------------------------- |
| Profil           | Eklenmedi                                | Tek kullanıcılı yerel uygulama, kişisel veri tutulmaması        |
| Sohbet geçmişi   | Tarayıcıda (localStorage)                | Backend değişmeden kalıcı geçmiş                                |
| Kaynak süzme     | Arayüzde, cevaptaki numaralara göre      | Backend değişmeden yalnızca kullanılan kaynakların gösterilmesi |
| Kaynak gösterimi | Kartçıklar                               | Daha kompakt ve okunaklı                                        |
| Pencereler       | Yerel `<dialog>`                         | Ek kütüphane gerekmemesi                                        |
| Uygulama sırası  | Dört adım, her biri ayrı test ve commit  | Hatanın kaynağının bulunabilmesi                                |
| Yorum satırları  | Sadece önemli yerlerde tek satırlık `//` | Okunabilirlik                                                   |
| Ollama durumu    | Sağlık kontrolüne eklenmedi              | Sonraya bırakıldı                                               |

### Karşılaşılan Sorunlar ve Çözümleri

| Sorun                                                         | Neden                                       | Çözüm                                                          |
| ------------------------------------------------------------- | ------------------------------------------- | -------------------------------------------------------------- |
| `TS2322` (`ShownSource` tipi)                                 | `chat.ts` yeni sürümüyle değiştirilmemişti  | Dosya yeni sürümüyle değiştirildi                              |
| `toSorted` bulunamadı                                         | Frontend'in TypeScript hedefi ES2022        | `[...liste].sort()` kullanıldı                                 |
| Şablonda bir `@else` bloğu kayboldu                           | Kısmi kopyalama                             | Blok bütün olarak yeniden yapıştırıldı                         |
| Kaydırma çubuğu beyaz, dar ekranda kenar çubuğu kaybolmuyordu | Varsayılan tarayıcı stili ve sabit yerleşim | Kaydırma stili, tam genişlikte kaydırma alanı ve mobil çekmece |
| `git diff` beklenenden az dosya gösterdi                      | Sadeleştirilmiş bir dosya yerine konmamıştı | Dosya yerleştirildi ve kontrol tekrarlandı                     |

### Öğrenilen Kavramlar

* **localStorage:** Tarayıcıda anahtar-değer olarak kalıcı veri saklama. Sadece metin tuttuğu için veri JSON'a çevriliyor. Dolu ya da kapalı olabileceği için `try/catch` gerekiyor.
* **`effect`:** Bir signal değiştiğinde yan etki (kaydetme) çalıştırmak.
* **`input()` ve `output()`:** Bileşenler arasında veri ve olay aktarımı.
* **`matchMedia`:** CSS medya sorgusunun koddan izlenmesi.
* **Pointer capture:** Sürükleme sırasında olayların aynı öğeye gelmeye devam etmesi.
* **`<dialog>` ve `showModal`:** Ek kütüphane olmadan erişilebilir pencereler.
* **Sağlık kontrolü (health check):** Sunucunun ayakta olup olmadığının düzenli aralıklarla sorgulanması.
* **Ayrıştırıcıyla kod dönüştürme:** Kodu metin olarak değil, sözdizimi ağacı üzerinden değiştirmek.

### Sonraki Bölüm

Bu aşamanın sonunda arayüz, geçmiş sohbetlerin saklandığı ve listelendiği, telefonda da kullanılabilen bir sohbet uygulamasına dönüştü. Kaynaklar artık cevapta gerçekten kullanılanlara göre süzülüp kartçık olarak gösteriliyor. Kullanıcı sunucunun durumunu görebiliyor, hatalı bir isteği tek tıkla tekrarlayabiliyor ve rehberden chatbot'un neleri cevaplayabildiğini öğrenebiliyor.

Proje artık son hâlinde. Testler ve Değerlendirme bölümünde projenin nasıl test edildiğini ve hangi sonuçların beklendiğini göreceksiniz.
