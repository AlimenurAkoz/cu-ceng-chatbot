# 💬 Sohbet Arayüzü

Bu bölümde, Belge İndeksleme bölümünde yazılan API'yi kullanan bir Angular sohbet ekranı geliştirilmektedir. Ekran soruyu API'ye gönderir, cevabı kaynaklarıyla birlikte gösterir ve hataları anlaşılır bir dille bildirir. Ayrıca "Peki ne zaman yapılıyor?" gibi önceki mesajlara dayanan devam sorularının (follow-up questions) cevaplanabilmesi için backend'e soru yeniden yazma adımı eklenmektedir.

Bu bölümün sonunda:

1. http://localhost:4200 adresinde çalışan bir sohbet ekranınız olacak.
2. Ekran, backend'e soruyla birlikte son 6 mesajı da gönderecek.
3. Backend devam sorularını önce bağımsız bir soruya çevirip sonra arayacak.

### Genel Akış

```
Tarayıcı (Angular, localhost:4200)                     Backend (Express, localhost:3000)
┌───────────────────────────────┐   POST /api/chat    ┌──────────────────────────────────────┐
│ Chat bileşeni (signals)       │ ──────────────────► │ Doğrulama (soru + geçmiş)            │
│  - mesaj listesi              │  { question,        │ Geçmiş varsa: soruyu yeniden yazma   │
│  - son 6 mesaj → history      │    history }        │   (rewriteQuestion, ek model çağrısı)│
│ ChatService (HttpClient)      │                     │ answerQuestion (RAG akışı)           │
│  - 180 sn zaman aşımı         │ ◄────────────────── │                                      │
│  - hata → kullanıcı mesajı    │  { answer, sources, └──────────────────────────────────────┘
└───────────────────────────────┘    rewrittenQuestion, ... }
```

Backend durumsuz (stateless) çalışır: sohbet geçmişi sunucuda saklanmaz, her istekte arayüz tarafından gönderilir. Böylece veritabanında sohbet tabloları açmaya gerek kalmaz.

### 1. Angular Projesini Oluşturun

Angular CLI 22'nin kurulu olduğunu kontrol edin (bkz. Giriş):

```powershell
ng version
```

Kök klasörde projeyi oluşturun:

```powershell
ng new frontend --style=scss --ssr=false --routing=true --zoneless=true --ai-config=none --skip-git --package-manager=npm
```

| Seçenek           | Neden                                                                                                      |
| ----------------- | ---------------------------------------------------------------------------------------------------------- |
| `--style=scss`    | İç içe yazım ve BEM tarzı sınıf adlarını (`&--user` → `.message--user`) kısa yazabilmek                    |
| `--ssr=false`     | Sunucu tarafında render bu proje için gereksiz                                                             |
| `--routing=true`  | Adreslere göre sayfa yönlendirmesi                                                                         |
| `--zoneless=true` | Zone.js yerine signals ile değişiklik algılama. Angular'ın şu an önerdiği yaklaşım                         |
| `--skip-git`      | Proje kökü zaten bir Git deposu. `frontend/` içinde ikinci bir depo oluşursa dosyalar ana depoya eklenemez |

İç içe Git deposu oluşmadığını ve `node_modules` klasörünün depoya girmediğini kontrol edin (kökte):

```powershell
Test-Path frontend\.git
git status --short --untracked-files=all | Select-String node_modules
```

İlk komut `False` yazmalı, ikincisi hiçbir şey yazmamalı. Uygulamayı çalıştırın (`frontend/` klasöründe):

```powershell
npm start
```

http://localhost:4200 adresinde Angular'ın varsayılan sayfası açılmalı.

### 2. API Adresini ve HTTP İstemcisini Tanımlayın

`frontend/` klasöründe ortam dosyalarını oluşturun:

```powershell
ng generate environments
```

| Dosya                                         | İçerik                                                                     |
| --------------------------------------------- | -------------------------------------------------------------------------- |
| `src/environments/environment.development.ts` | `apiUrl: 'http://localhost:3000/api'` (geliştirme)                         |
| `src/environments/environment.ts`             | `apiUrl: '/api'` (arayüz ve API'nin aynı adresten sunulacağı varsayımıyla) |

Backend'deki CORS ayarı `http://localhost:4200` adresine zaten izin verdiği için geliştirme sunucusunda proxy kullanılmaz.

`src/app/app.config.ts` dosyasına HTTP istemcisini ekleyin:

```ts
providers: [
  provideBrowserGlobalErrorListeners(),
  provideHttpClient(withFetch()),
  provideRouter(routes)
]
```

Tam dosyalar: [`app.config.ts`](https://github.com/AlimenurAkoz/cu-ceng-chatbot/blob/main/frontend/src/app/app.config.ts), [`environment.development.ts`](https://github.com/AlimenurAkoz/cu-ceng-chatbot/blob/main/frontend/src/environments/environment.development.ts)

### 3. Tipleri ve Servisi Yazın

Sohbet bileşenini oluşturun:

```powershell
ng generate component chat
```

Angular 22'nin adlandırma kuralına göre dosya adlarında `.component` eki yoktur (`chat.ts`, `chat.html`, `chat.scss`).

#### chat.models.ts

`src/app/chat/chat.models.ts` dosyası backend cevabıyla aynı yapıdaki tipleri ve backend doğrulamalarıyla aynı sınırları tutar:

```ts
export interface ChatResponse {
  answer: string;
  notFound?: boolean | undefined;
  sources: Source[];
  searchMs: number;
  answerMs: number;
  inputTokens?: number | undefined;
  rewrittenQuestion?: string | undefined;
  rewriteMs?: number | undefined;
}

export const MAX_QUESTION_LENGTH = 500;
export const MAX_HISTORY_TURNS = 6;
export const MAX_HISTORY_CONTENT = 1000;
```

Sınırlar iki tarafta da aynı olmalıdır; yoksa arayüzün izin verdiği bir soruyu backend reddeder.

Tam dosya: [`chat.models.ts`](https://github.com/AlimenurAkoz/cu-ceng-chatbot/blob/main/frontend/src/app/chat/chat.models.ts)

#### chat.service.ts

HTTP işlemleri bileşenden ayrı bir servistedir. Böylece bileşen yalnızca ekranla ilgilenir, istek biçimindeki bir değişiklik tek bir dosyada yapılır.

```ts
const REQUEST_TIMEOUT_MS = 180_000;

ask(question: string, history: HistoryTurn[]): Observable<ChatResponse> {
  return this.http
    .post<ChatResponse>(this.chatUrl, { question, history })
    .pipe(timeout(REQUEST_TIMEOUT_MS));
}
```

`toUserMessage` fonksiyonu hataları kullanıcıya gösterilecek mesaja çevirir:

| Durum                                                | Kullanıcıya gösterilen mesaj                   |
| ---------------------------------------------------- | ---------------------------------------------- |
| Zaman aşımı (`TimeoutError`)                         | "Cevap çok uzun sürdü. Lütfen tekrar deneyin." |
| Durum kodu 0 (backend kapalı ya da CORS engeli)      | "Sunucuya ulaşılamadı…"                        |
| Backend'in gönderdiği `{ error }` mesajı (400 / 500) | Backend'in mesajı olduğu gibi                  |
| Diğer durumlar                                       | Genel bir hata mesajı                          |

Tam dosya: [`chat.service.ts`](https://github.com/AlimenurAkoz/cu-ceng-chatbot/blob/main/frontend/src/app/chat/chat.service.ts)

### 4. Sohbet Ekranını Yazın

#### Depodaki dosyalar hakkında

Depodaki sohbet ekranı projenin son hâlidir. Bu bölümde anlatılan işleyişin yanında, Arayüzün Yenilenmesi bölümünde eklenen sohbet geçmişini, kenar çubuğunu ve kaynak kartçıklarını da içerir. Arayüz kodu backend'den bağımsız olduğu için en kolay yol şudur:

1. Depodan şu dosya ve klasörleri `frontend/src/` altına aynı yerlere kopyalayın:
   * [`app/chat/`](../../frontend/src/app/chat) (bütün dosyalarıyla)
   * [`app/sidebar/`](../../frontend/src/app/sidebar)
   * [`styles.scss`](https://github.com/AlimenurAkoz/cu-ceng-chatbot/blob/main/frontend/src/styles.scss)
2. Depodaki [`public/`](../../frontend/public) klasöründeki `logo.png`, `background-image.png` ve `favicon.ico` dosyalarını `frontend/public/` klasörüne kopyalayın.
3. `app.html` dosyasının içeriğini yalnızca `<router-outlet />` olarak bırakın.

Bu bölümde ekranın temel işleyişine, sonraki bölümde eklenen özelliklere odaklanacağız.

#### Yönlendirme

`src/app/app.routes.ts`:

```ts
export const routes: Routes = [
  { path: '', component: Chat },
  { path: '**', redirectTo: '' },
];
```

Ana adres sohbet ekranını açar, bilinmeyen adresler ana adrese yönlendirilir.

#### Ekranın durumu

Ekranın durumu signals ile tutulur. Bir signal'in değeri değiştiğinde onu kullanan şablon ve hesaplamalar kendiliğinden güncellenir.

| Signal                 | Görevi                                                                                    |
| ---------------------- | ----------------------------------------------------------------------------------------- |
| `draft`                | Yazı kutusundaki metin                                                                    |
| `loading`              | Cevap beklenirken "yazıyor" göstergesini açmak ve yeni gönderimi engellemek               |
| `canSend` (`computed`) | Metin boş değilse, 500 karakteri geçmiyorsa ve önceki istek bitmişse gönderime izin verir |

Şablonda Angular'ın yeni `@if`, `@for` ve `track` yazımı kullanılır. Enter tuşu soruyu gönderir, Shift+Enter yeni satır açar. Yeni mesaj geldiğinde liste `afterRenderEffect` ve `viewChild` ile kendiliğinden en alta kayar.

#### Soru gönderme ve geçmiş

`send()` metodu şunları yapar:

1. Kullanıcının mesajını sohbete ekler.
2. Önceki mesajlardan son 6 tanesini geçmiş (`history`) olarak hazırlar. Hata mesajları bağlam sayılmadığı için geçmişe eklenmez, her mesaj en fazla 1000 karakterle kırpılır.
3. `ChatService.ask()` ile soruyu ve geçmişi gönderir.
4. Cevap geldiğinde cevabı ve kaynakları sohbete ekler. Soru yeniden yazıldıysa cevabın altında "Aranan: …" satırı gösterilir; böylece backend'in hangi soruyla arama yaptığı görülür.
5. Hata olursa `toUserMessage` ile anlaşılır bir hata mesajı gösterir.

Tam dosya: [`chat.ts`](https://github.com/AlimenurAkoz/cu-ceng-chatbot/blob/main/frontend/src/app/chat/chat.ts)

#### Görünüm

| Öğe             | Açıklama                                                                                                                                                          |
| --------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Renkler         | `styles.scss` içinde CSS değişkenleri (`--brand`, `--bg`, `--text` vb.) olarak tek bir yerde tanımlı. Temayı değiştirmek için yalnızca burayı değiştirmek yeterli |
| Bilgi notu      | "Cevaplar resmî belgelere dayanır ancak hata içerebilir…" uyarısı                                                                                                 |
| Karakter sınırı | Yazı kutusu backend'deki kontrolle aynı şekilde 500 karakterle sınırlı                                                                                            |

### 5. Devam Sorularını Destekleyin

Vektör araması yalnızca son soruyla yapıldığında, "Peki ne zaman yapılıyor?" gibi sorularda konu (örneğin bütünleme) soruda geçmediği için ilgili belgeler bulunamaz. Bu yüzden, geçmiş boş değilse aramadan önce dil modeline ek bir çağrı yapılır ve son soru, önceki mesajları okumadan da anlaşılabilecek bağımsız bir soruya çevrilir (question rewriting). RAG akışı (`answerQuestion`) hiç değişmeden bu yeni soruyla çalışır.

#### history.ts

`backend/src/rag/history.ts` dosyası arayüzden gelen geçmişi kontrol eder. `req.body` içeriğine güvenilmediği için geçmiş `unknown` olarak alınır ve tek tek doğrulanır:

```ts
export function parseHistory(value: unknown): HistoryResult {
    if (value === undefined) return { ok: true, turns: [] };
    if (!Array.isArray(value)) return { ok: false, error: "Geçmiş bir dizi olmalıdır!" };
    if (value.length > MAX_HISTORY_TURNS) { ... }
    ...
}
```

Fonksiyon ya `{ ok: true, turns }` ya da `{ ok: false, error }` döndürür. TypeScript, `ok` alanına bakarak hangi alanların bulunduğunu kendisi çıkarır (ayrıştırılmış birleşim, discriminated union).

Tam dosya: [`backend/src/rag/history.ts`](https://github.com/AlimenurAkoz/cu-ceng-chatbot/blob/main/backend/src/rag/history.ts)

#### rewrite.ts

`backend/src/rag/rewrite.ts` dosyası geçmişi ve son soruyu modele verip bağımsız soruyu ister. Prompt kısa tutulmuştur, çünkü küçük modelin kural sayısı arttıkça kurallara daha az uyduğu Belge İndeksleme bölümünde görülmüştü:

```
1. Soruyu CEVAPLAMA, sadece yeniden yaz.
2. Son soruda konu eksikse, geçmişte konuşulan EN SON dersi veya konuyu soruya açıkça ekle.
3. Son soru zaten bağımsızsa aynen yaz.
4. Sadece soruyu yaz; açıklama, tırnak veya ön ek ekleme.
5. Türkçe yaz.
```

Model çıktısının yalnızca ilk satırı alınır, "Bağımsız soru:" gibi ön ekler ve tırnaklar temizlenir. Çıktı boşsa ya da 500 karakterden uzunsa öğrencinin kendi sorusu kullanılır.

Depodaki dosyada ayrıca bir **anlam kontrolü** (`keepsMeaning`) vardır: yeniden yazılan soru asıl sorunun anlamlı kelimelerini kaybetmişse reddedilir. Bu kontrolün neden eklendiği Arama ve Cevap Üretimi bölümünde anlatılıyor; dosyayı şimdiden bu hâliyle kullanabilirsiniz.

Tam dosya: [`backend/src/rag/rewrite.ts`](https://github.com/AlimenurAkoz/cu-ceng-chatbot/blob/main/backend/src/rag/rewrite.ts)

#### server.ts

Bu noktada `server.ts` dosyasını depodaki son hâliyle değiştirebilirsiniz: [`backend/src/server.ts`](https://github.com/AlimenurAkoz/cu-ceng-chatbot/blob/main/backend/src/server.ts). Belge İndeksleme bölümündeki hâline göre farkları:

| Değişiklik         | Açıklama                                                                                                                       |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------ |
| Geçmiş doğrulama   | `parseHistory` geçersiz bir geçmişte 400 döndürür                                                                              |
| Soru yeniden yazma | Geçmiş varsa `rewriteQuestion` çağrılır, terminale `[rewrite] "eski" → "yeni"` yazılır. Geçmiş yoksa ek model çağrısı yapılmaz |
| Cevap alanları     | Cevaba `rewrittenQuestion` ve `rewriteMs` alanları eklenir                                                                     |
| JSON sınırı        | 10 KB → 32 KB. 6 × 1000 karakterlik Türkçe metin 10 KB'ı aşabiliyor                                                            |
| Isınma             | Sunucu açılınca modelleri belleğe yükleyen `warmUp` fonksiyonu. Neden eklendiği Veri Toplama (Crawler) bölümünde anlatılıyor   |

```ts
const parsed = parseHistory(req.body?.history);
if (!parsed.ok) {
    res.status(400).json({ error: parsed.error });
    return;
}

let searchQuestion = cleanQuestion;
if (parsed.turns.length > 0) {
    const rewritten = await rewriteQuestion(parsed.turns, cleanQuestion);
    searchQuestion = rewritten.question;
}

const result = await answerQuestion(searchQuestion);
```

Depodaki `server.ts`, Belge İndeksleme bölümünde yazdığınız `answer.ts` ile birlikte çalışır.

### 6. Birlikte Çalıştırın

Backend ve arayüzü iki ayrı terminalde başlatın:

```powershell
# backend/ klasöründe
npm run typecheck
npm run dev
```

```powershell
# frontend/ klasöründe
npm start
```

Tarayıcıda http://localhost:4200 adresini açın.

### Kontrol

| Test                                                                                           | Beklenen                                                                  |
| ---------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| Staj sorusu                                                                                    | Doğru cevap ve kaynak                                                     |
| Devam sorusu: "Staja başlamadan önce hangi belgeler gerekiyor?" → "Peki staj bittikten sonra?" | Cevabın altında "Aranan: …" satırında bağımsız soru, cevap konuyla ilgili |
| Backend kapalıyken soru                                                                        | "Sunucuya ulaşılamadı…" mesajı                                            |
| Geçersiz geçmiş (aşağıdaki komut)                                                              | 400 ve "Geçmiş bir dizi olmalıdır!"                                       |

Geçersiz geçmişi PowerShell'den test edin:

```powershell
$body = '{"question":"test","history":"x"}'
try { Invoke-WebRequest -Uri http://localhost:3000/api/chat -Method Post -ContentType 'application/json; charset=utf-8' -Body ([System.Text.Encoding]::UTF8.GetBytes($body)) -UseBasicParsing } catch { $_.ErrorDetails.Message }
```

#### Zaman aşımı sorunu

Geliştirme sırasında ilk testte tarayıcı 90 saniye bekledikten sonra zaman aşımı mesajı verdi. Backend terminalinde hata yoktu, tarayıcı konsolunda ise `TimeoutError` vardı; yani beklemeyi bırakan arayüzdü. Backend'e arayüz olmadan doğrudan istek gönderilip süre ölçüldü:

```powershell
$body = '{"question":"Staj kaç iş günü?"}'
Measure-Command { $r = Invoke-WebRequest -Uri http://localhost:3000/api/chat -Method Post -ContentType 'application/json; charset=utf-8' -Body ([System.Text.Encoding]::UTF8.GetBytes($body)) -UseBasicParsing -TimeoutSec 300; $r.Content | Out-Host }
```

Toplam süre 19,8 saniyeydi: embedding modeli bu istekte belleğe yüklendiği için arama 5,1 saniye, cevap üretimi 14,5 saniye sürdü. Sorunun soğuk başlangıç olduğu anlaşıldı ve arayüzdeki zaman aşımı 180 saniyeye çıkarıldı. Siz de ilk sorunun uzun sürdüğünü görürseniz bunun nedeni budur.

### Verilen Kararlar

| Karar               | Seçim                                    | Gerekçe                                                 |
| ------------------- | ---------------------------------------- | ------------------------------------------------------- |
| Angular sürümü      | 22                                       | Güncel sürüm, daha uzun destek                          |
| Değişiklik algılama | Zoneless + signals                       | Angular'ın önerdiği güncel yaklaşım                     |
| Git yapısı          | Tek depo (`--skip-git`)                  | İç içe depo sorununu önlemek                            |
| API erişimi         | Doğrudan istek, proxy yok                | CORS backend'de zaten ayarlı                            |
| HTTP katmanı        | Ayrı servis (`ChatService`)              | Görevlerin ayrılması                                    |
| Zaman aşımı         | 180 sn                                   | Soğuk başlangıçta 90 sn yetmedi                         |
| Sohbet geçmişi      | Arayüzde tutulur, her istekte gönderilir | Veritabanı tablosu olmadan devam sorularını desteklemek |
| Devam soruları      | Soru yeniden yazma                       | Mevcut RAG akışını değiştirmeden kullanabilmek          |

### Karşılaşılan Sorunlar ve Çözümleri

| Sorun                                                                             | Neden                                                                                                | Çözüm                                                                                      |
| --------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `ng generate component chat` → "A merge conflicted on path …/chat.spec.ts"        | Bileşen ilk çalıştırmada zaten oluşmuştu                                                             | `Get-ChildItem src\app\chat` ile dosyaların oluştuğunu kontrol edin. `--force` kullanmayın |
| `git add frontend` → "pathspec 'frontend' did not match any files"                | Komut `frontend/` klasörünün içinden çalıştırıldı                                                    | Git komutlarını proje kökünden çalıştırın                                                  |
| Tarayıcıda 90 sn sonra zaman aşımı                                                | Soğuk başlangıç (modellerin belleğe yüklenmesi)                                                      | Zaman aşımı 180 sn                                                                         |
| `TS2551: Property '...' does not exist on type 'Chat'`                            | Şablonda kullanılan bir alan bileşen sınıfında yoktu                                                 | Alanı sınıfa ekleyin                                                                       |
| Kullanıcının soruları ekranda görünmüyor, devam soruları yanlış yeniden yazılıyor | Kullanıcının mesajını listeye ekleyen satır silinmişti, geçmişe yalnızca asistan cevapları gidiyordu | `send()` metodunda kullanıcı mesajının eklendiğini kontrol edin                            |

### Öğrenilen Kavramlar

* **Signals ve `computed`:** Değeri değişince onu kullanan yerlerin kendiliğinden güncellendiği reaktif durum.
* **`afterRenderEffect` ve `viewChild`:** Ekran çizildikten sonra DOM üzerinde işlem yapmak (otomatik kaydırma) ve şablondaki bir öğeye erişmek.
* **Yeni denetim akışı (`@for`, `@if`, `track`):** `track`, liste güncellenirken hangi öğenin değiştiğini Angular'a söyler.
* **`HttpClient`, `Observable`, `timeout`:** İsteği bir akış olarak ele almak ve zaman aşımı eklemek.
* **Durum kodu 0:** Sunucudan hiç cevap gelmemesi (sunucu kapalı ya da CORS engeli).
* **Durumsuz API:** Bağlamın sunucuda tutulmaması, her istekte arayüz tarafından gönderilmesi.
* **Soru yeniden yazma:** Devam sorusunu aramadan önce bağımsız bir soruya çevirmek.
* **Ayrıştırılmış birleşim (discriminated union):** Bir alanın değerine göre TypeScript'in diğer alanları çıkarması.

### Sonraki Bölüm

Chatbot artık tarayıcıdan kullanılabiliyor. Ancak bilgi kaynağı, elle kaydedilmiş birkaç PDF. Veri Toplama (Crawler) bölümünde bölümün web sitesini otomatik olarak tarayan bir crawler yazacaksınız.
