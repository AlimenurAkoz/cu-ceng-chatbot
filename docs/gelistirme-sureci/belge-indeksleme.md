# 📄 Belge İndeksleme

Bu bölümde RAG sisteminin çekirdeği kurulmaktadır. Belgeler metne çevrilip parçalara bölünür, her parçanın vektörü hesaplanıp veritabanına yazılır. Ardından soruya en yakın parçaları bulup dil modeline yalnızca bu parçalara dayanarak cevap yazdıran bir betik ve aynı işi web üzerinden sunan bir Express API yazılır.

Bu bölümün sonunda:

1. `npm run ingest` komutu `data/raw/` klasöründeki belgeleri indeksleyecek.
2. `npm run ask -- "soru"` komutu terminalden kaynaklı bir cevap verecek.
3. `POST /api/chat` adresi aynı cevabı JSON olarak döndürecek.

### 1. Deneme Belgelerini Hazırlayın

Bu bölümde sistemi birkaç belgeyle kurup deneyeceksiniz. Belgelerin otomatik olarak toplanması Veri Toplama (Crawler) bölümünde gelecek.

Bölüm sitesinin (https://ceng1.cumhuriyet.edu.tr) şu sayfalarını tarayıcıda açın ve "PDF olarak kaydet" ile `data/raw/` klasörüne kaydedin:

| Sayfa                                      | Dosya adı                  |
| ------------------------------------------ | -------------------------- |
| Lisans - Genel Bilgiler                    | `general-information.pdf`  |
| Staj - Tanımlar ve Genel Kurallar          | `internship-general.pdf`   |
| Staj - Staj Öncesi ve Sonrası Yapılacaklar | `internship-important.pdf` |

Dosya adlarını aynen bu şekilde verin. Crawler eklendiğinde bu adlardaki eski kayıtlar veritabanından kendiliğinden silinecek.

PDF'e kaydederken:

* Sayfadaki açılır bölümlerin hepsini açın, yoksa kapalı bölümlerin içeriği PDF'e girmez.
* Yazdırma ayarlarında üst bilgi ve alt bilgiyi kapatın.
* PDF'te metnin seçilebildiğini kontrol edin. Resim hâlindeki (taranmış) PDF'lerden metin çıkarılamaz.

> **Neden bu sayfalar?** Staj belgeleri listesi gibi birden fazla sayfaya yayılan bilgiler, parçalama ayarlarını denemek için iyi bir örnektir. Bölüm sitesindeki "Mühendislik Tamamlama" sayfası ise lisans öğrencileri için değil, teknik öğretmen unvanı olanlar için ayrı bir programı anlattığı için hiçbir aşamada alınmadı.

### 2. Paketleri Kurun

`backend/` klasöründe:

```powershell
npm install pdf-parse @langchain/textsplitters @langchain/pgvector pg
npm install -D @types/pg
npm ls @langchain/core
```

| Paket                      | Görevi                          |
| -------------------------- | ------------------------------- |
| `pdf-parse` (v2)           | PDF dosyalarından metin çıkarır |
| `@langchain/textsplitters` | Metni parçalara böler           |
| `@langchain/pgvector`      | pgvector üzerinde vektör deposu |
| `pg`                       | PostgreSQL sürücüsü             |
| `@types/pg`                | `pg` paketinin tip tanımları    |

`npm ls` çıktısında `@langchain/core` paketinin yine tek bir sürümü görünmeli.

### 3. Modelleri Tek Yerde Oluşturun

`src/rag/models.ts` dosyasını oluşturun. Sohbet modeli ve embedding modeli projede tek bir yerde oluşturulur, diğer dosyalar buradan alır.

```ts
const KEEP_ALIVE = "30m";
// Cevap uzunluğu üst sınırı (token)
const MAX_ANSWER_TOKENS = 400;

export const chatModel = new ChatOllama({
    model: config.chatModel,
    baseUrl: config.ollamaBaseUrl,
    temperature: 0,
    keepAlive: KEEP_ALIVE,
    numPredict: MAX_ANSWER_TOKENS,
});

export const embeddings = new OllamaEmbeddings({
    model: config.embedModel,
    baseUrl: config.ollamaBaseUrl,
    keepAlive: KEEP_ALIVE,
});
```

| Ayar               | Neden                                                                                                                                                                                                                     |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `keepAlive: "30m"` | Ollama kullanılmayan modelleri varsayılan olarak 5 dakika sonra bellekten çıkarır ve sonraki ilk soru model yüklenirken 10-20 saniye sürer. 30 dakika, kısa aralarla sorulan sorularda modelin yeniden yüklenmesini önler |
| `numPredict: 400`  | Cevap en fazla 400 token olabilir. Çok uzun ve yavaş cevapları önler                                                                                                                                                      |
| `temperature: 0`   | Her seferinde en olası cevap, yani tutarlı sonuç                                                                                                                                                                          |

Tam dosya: [`backend/src/rag/models.ts`](https://github.com/AlimenurAkoz/cu-ceng-chatbot/blob/main/backend/src/rag/models.ts)

### 4. Vektör Deposunu Tanımlayın

`src/rag/vectorStore.ts` dosyası, LangChain'in `PGVectorStore` sınıfını projenin veritabanına bağlar:

```ts
export const CHUNKS_TABLE = "chunks";

export async function getVectorStore(): Promise<PGVectorStore> {
    return PGVectorStore.initialize(embeddings, {
        postgresConnectionOptions: { connectionString: config.databaseUrl },
        tableName: CHUNKS_TABLE,
        columns: {
            idColumnName: "id",
            vectorColumnName: "embedding",
            contentColumnName: "content",
            metadataColumnName: "metadata",
        },
        distanceStrategy: "cosine",
    });
}
```

`chunks` tablosu ilk kullanımda LangChain tarafından oluşturulur:

| Sütun       | İçerik                                                     |
| ----------- | ---------------------------------------------------------- |
| `id`        | Parçanın benzersiz kimliği                                 |
| `embedding` | 1024 boyutlu vektör                                        |
| `content`   | Parçanın metni                                             |
| `metadata`  | JSON. Parçanın kaynağı (`source`) ve başlığı gibi bilgiler |

Mesafe ölçüsü olarak cosine seçildi. Cosine mesafesinde 0 "anlamca aynı" demektir, değer büyüdükçe metinler birbirinden uzaklaşır.

Tam dosya: [`backend/src/rag/vectorStore.ts`](https://github.com/AlimenurAkoz/cu-ceng-chatbot/blob/main/backend/src/rag/vectorStore.ts)

Veritabanı sorgularını doğrudan SQL ile yazmak için bir bağlantı havuzu da gerekir. `src/db/pool.ts`:

```ts
import pg from "pg";
import { config } from "../config.js";

export const pool = new pg.Pool({ connectionString: config.databaseUrl });
```

### 5. Belgeleri Okuyun ve Temizleyin

`src/ingest/loaders.ts` dosyası PDF ve metin dosyalarını okur. PDF'ten çıkan metne şu temizlik adımları uygulanır:

```ts
function cleanText(text: string): string {
    return text
        .replace(/\r\n/g, "\n")
        .replace(/[ \t]+/g, " ")
        .replace(/-\n(?=\p{Ll})/gu, "")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
}
```

| Adım                                                                                    | Neden                                                                    |
| --------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| `\r\n` → `\n`                                                                           | Windows satır sonlarını tek tipe çevirmek                                |
| Art arda boşluk ve sekmeleri teke indirmek                                              | Gereksiz boşlukları atmak                                                |
| Satır sonunda tireyle bölünmüş kelimeleri birleştirmek (`yönet-\nmelik` → `yönetmelik`) | Bölünmüş kelimeleri düzeltmek. Türkçe küçük harfler `\p{Ll}` ile tanınır |
| Üç ve daha fazla boş satırı paragraf boşluğuna indirmek                                 | Paragraf yapısını korumak                                                |

PDF'in sayfaları **tek bir satır sonuyla** (`\n`) birleştirilip tek bir belge olarak döndürülür:

```ts
const fullText = cleanText(result.pages.map((p) => p.text).join("\n"));
```

Bunun nedeni aşağıdaki "Cevap Kalitesinin İyileştirilmesi" bölümünde anlatılıyor: sayfalar boş satırla birleştirilince sayfa geçişleri listeleri ortasından bölüyordu.

Tam dosya: [`backend/src/ingest/loaders.ts`](https://github.com/AlimenurAkoz/cu-ceng-chatbot/blob/main/backend/src/ingest/loaders.ts)

### 6. Parçalama Ayarlarını Yazın

`src/ingest/splitter.ts`:

```ts
import { RecursiveCharacterTextSplitter } from "@langchain/textsplitters";

export const splitter = new RecursiveCharacterTextSplitter({
    chunkSize: 1500,
    chunkOverlap: 300,
});
```

`RecursiveCharacterTextSplitter` metni önce paragraflardan, sonra satırlardan, kelimelerden ve en son karakterlerden böler. Parça boyutu karakter cinsindendir. Örtüşme (overlap), art arda gelen iki parçanın sonundaki ve başındaki 300 karakterin ortak olmasıdır; böylece bir parçanın sonunda kesilen bilgi, sonraki parçanın başında da bulunur.

> **Neden 1500 / 300?** İlk denemede 1000 / 150 kullanıldı ve staj belgeleri listesi iki parçaya bölündü. 1500 karakterde liste ve başlığı aynı parçada kaldı. Bedeli, her parçada daha fazla konunun bir arada olması ve arama isabetinin biraz düşmesi.

### 7. İndeksleme Betiğini Yazın

`src/scripts/ingest.ts` dosyası `data/raw/` klasöründeki `.pdf`, `.md` ve `.txt` dosyalarını sırayla işler:

```ts
const chunks = await splitter.splitDocuments(docs);
await store.delete({ filter: { source: file } });
await store.addDocuments(chunks);
```

Her dosya için önce o dosyaya ait eski parçalar silinir, sonra yeni parçalar eklenir. Böylece betik ikinci kez çalıştırıldığında aynı parçalar tekrar eklenmez (tekrar çalıştırılabilirlik, idempotency). Metni 200 karakterden kısa çıkan dosyalar (ör. resim hâlindeki PDF'ler) atlanır.

Tam dosya: [`backend/src/scripts/ingest.ts`](https://github.com/AlimenurAkoz/cu-ceng-chatbot/blob/main/backend/src/scripts/ingest.ts)

> **Depodaki dosyayla bir fark:** Depodaki `ingest.ts`, dosya listesini süzerken `&& f !== "exam-regulations.pdf"` koşulunu da içerir. Bu koşul, yönetmeliğin daha sonra crawler tarafından madde madde okunmaya başlamasıyla eklendi (bkz. Yeni Kaynaklar). Bu bölümde bu koşulu yazmanıza gerek yok.

Veritabanının çalıştığından emin olun (kökte `docker compose up -d`), sonra `backend/` klasöründe:

```powershell
npm run ingest
```

Her dosya için kaç parça oluştuğu yazılır. Sonucu veritabanında da kontrol edin:

```powershell
docker exec -it cu_ceng_postgres psql -U cuceng -d cu_ceng_chatbot -c "SELECT metadata->>'source', count(*) FROM chunks GROUP BY 1 ORDER BY 1;"
docker exec -it cu_ceng_postgres psql -U cuceng -d cu_ceng_chatbot -c "SELECT vector_dims(embedding) FROM chunks LIMIT 1;"
```

İlk sorgu her dosyanın parça sayısını, ikincisi `1024` yazmalı. `npm run ingest` komutunu bir kez daha çalıştırıp parça sayılarının değişmediğini de kontrol edin.

### 8. Soru-Cevap Fonksiyonunu Yazın

Soru-cevap mantığı `src/rag/answer.ts` dosyasındaki `answerQuestion` fonksiyonunda durur. Hem terminal betiği hem de API sunucusu bu fonksiyonu kullanır. Fonksiyon şu adımları izler:

1. Soruya talimat önekini ekleyip vektöre çevirir.
2. Veritabanında soruya en yakın 4 parçayı mesafeleriyle birlikte bulur.
3. En yakın parça bile uzaksa (mesafe 0,6'dan büyükse) modeli hiç çağırmadan "bulunamadı" cevabı verir.
4. Parçaları `[1] (Kaynak: ...)` şeklinde numaralandırıp kurallarla birlikte modele gönderir.
5. Cevabı, kaynakları ve süreleri döndürür.

#### Talimat öneki

Kullanıcı soruları kısa ve soru cümlesi hâlindedir, belge parçaları ise uzun ve resmî bir dille yazılmıştır (asimetrik arama). Qwen3-Embedding modeli bu farkı kapatmak için sorguların başına görevi anlatan bir talimat eklenerek eğitilmiştir. Talimat yalnızca soruya eklenir, belgelere eklenmez:

```
Instruct: Given a university student's question, retrieve relevant passages from official university and department documents that answer the question
Query:<soru>
```

LangChain'in `embedQuery` metodu bu öneki kendisi eklemediği için önek kodda elle eklenir.

#### Bu bölümün answer.ts dosyası

Depodaki `answer.ts` projenin son hâlidir ve sonraki bölümlerde eklenecek hibrit aramayı ve kod kurallarını içerir. Bu bölümde dosyanın aşağıdaki temel hâlini yazın. Sonraki bölümlerde adım adım genişleteceksiniz.

```ts
import { pool } from "../db/pool.js";
import { chatModel, embeddings } from "./models.js";
import { CHUNKS_TABLE } from "./vectorStore.js";

const TOP_K = 4;
const MAX_DISTANCE = 0.6;
const NOT_FOUND_ANSWER = "Bu sorunun cevabı bulunamadı. Detay için bölüm sekreterliğine veya danışman hocanıza danışabilirsiniz.";
const QUERY_INSTRUCTION = "Given a university student's question, retrieve relevant passages from official university and department documents that answer the question";
const SYSTEM_PROMPT = `Sen Sivas Cumhuriyet Üniversitesi Bilgisayar Mühendisliği bölümünün öğrenci asistanısın. Sadece "Kaynaklar" bölümündeki bilgilerle cevap ver.
Kurallar:
1. Kaynaklarda olmayan bilgiyi ekleme, tahmin yürütme.
2. Kaynaklar soruyu hiç cevaplamıyorsa sadece şunu yaz: "${NOT_FOUND_ANSWER}"
3. Kaynaklar soruyu kısmen cevaplıyorsa bildiğin kısmı yaz, eksik kısım için "belgelerde bu bilgi yok" de.
4. Her bilginin sonuna kaynak numarasını [1] biçiminde yaz.
5. Türkçe, kısa ve anlaşılır cevap ver.`;

interface Row {
    content: string;
    metadata: { source: string; title?: string; page?: number };
    distance: number;
}

export interface Source {
    source: string;
    title?: string | undefined;
    page?: number | undefined;
    distance: number;
}

export interface AnswerResult {
    answer: string;
    notFound: boolean;
    sources: Source[];
    searchMs: number;
    answerMs: number;
    inputTokens?: number | undefined;
}

export async function answerQuestion(question: string): Promise<AnswerResult> {
    const start = performance.now();

    // Talimat öneki yalnızca soruya eklenir, belgelere eklenmez
    const queryVector = await embeddings.embedQuery(`Instruct: ${QUERY_INSTRUCTION}\nQuery:${question}`);
    const { rows } = await pool.query<Row>(
        `SELECT content, metadata, (embedding <=> $1::vector)::float8 AS distance
         FROM ${CHUNKS_TABLE}
         ORDER BY embedding <=> $1::vector
         LIMIT $2`,
        [JSON.stringify(queryVector), TOP_K],
    );

    const afterSearch = performance.now();
    const searchMs = Math.round(afterSearch - start);
    const sources: Source[] = rows.map((row) => ({
        source: row.metadata.source,
        title: row.metadata.title,
        page: row.metadata.page,
        distance: row.distance,
    }));

    // En yakın parça bile uzaksa modeli çağırmadan "bulunamadı" de
    const best = rows[0];
    if (!best || best.distance > MAX_DISTANCE) {
        return { answer: NOT_FOUND_ANSWER, notFound: true, sources, searchMs, answerMs: 0 };
    }

    const context = rows
        .map((row, i) => `[${i + 1}] (Kaynak: ${row.metadata.source})\n${row.content}`)
        .join("\n\n---\n\n");

    const reply = await chatModel.invoke([
        ["system", SYSTEM_PROMPT],
        ["human", `Kaynaklar:\n\n${context}\n\n---\n\nSoru: ${question}`],
    ]);
    const answer = reply.text.trim();

    return {
        answer,
        notFound: answer === NOT_FOUND_ANSWER,
        sources,
        searchMs,
        answerMs: Math.round(performance.now() - afterSearch),
        inputTokens:
            typeof reply.response_metadata?.prompt_eval_count === "number"
                ? reply.response_metadata.prompt_eval_count
                : undefined,
    };
}
```

| Kural                                   | Neden                                                   |
| --------------------------------------- | ------------------------------------------------------- |
| Sadece kaynaklardaki bilgileri kullan   | Cevabın belgelere dayanması (grounding)                 |
| Cevap yoksa sabit bir cümle yaz         | Uydurmanın önlenmesi ve bu cümlenin kodla tanınabilmesi |
| Bilginin bir kısmı varsa o kısmı yaz    | Eksik kısmın uydurulmasının önlenmesi                   |
| Her bilginin sonuna kaynak numarası yaz | Kaynak gösterme                                         |
| Türkçe, kısa ve anlaşılır cevap ver     | Üslup                                                   |

Kurallar her soruda aynı kaldığı için `system` mesajına, her soruda değişen kaynaklar ve soru ise `human` mesajına yazılır. Parçalara dosya adı yerine numara verilir, çünkü küçük model uzun dosya adlarını yanlış kopyalayabiliyor.

#### Terminal betiği

`src/scripts/ask.ts` dosyası soruyu komut satırından alır, `answerQuestion` fonksiyonunu çağırır ve cevabı, kaynakları, mesafeleri ve süreleri yazar.

Tam dosya: [`backend/src/scripts/ask.ts`](https://github.com/AlimenurAkoz/cu-ceng-chatbot/blob/main/backend/src/scripts/ask.ts)

Windows'ta npm, tırnak içindeki soruyu betiğe kelime kelime bölünmüş olarak gönderebilir. Bu yüzden betik bütün argümanları `process.argv.slice(2).join(" ")` ile birleştirir.

Deneyin (`backend/` klasöründe):

```powershell
npm run typecheck
npm run ask -- "Staja başlamadan önce hangi belgeleri hazırlamalıyım?"
npm run ask -- "Yemekhane saat kaçta açılıyor?"
```

`--` işaretinden sonraki metin betiğe aktarılır.

| Soru            | Beklenen                                                                                               |
| --------------- | ------------------------------------------------------------------------------------------------------ |
| Staj belgeleri  | Belgelerin tam listesi, cevapta `[1]` gibi kaynak numaraları, kaynak olarak `internship-important.pdf` |
| Yemekhane saati | Belgelerde olmadığı için sabit "bulunamadı" cümlesi, model çağrılmadığı için cevap süresi 0 ms         |

İlgili sorularda en yakın parçanın mesafesi 0,28-0,44 arasında, belgelerde olmayan sorularda 0,66'nın üzerinde çıkıyordu. 0,6 eşiği bu ölçümlere göre seçildi.

### 9. API Sunucusunu Yazın

Arayüzün soru-cevap sistemini kullanabilmesi için onu bir web servisi olarak sunmak gerekir.

```powershell
npm install express cors
npm install -D @types/express @types/cors
```

Web çatısı olarak en yaygın kullanılan Express 5 seçildi. Express 5, async route'larda oluşan hataları kendisi hata yakalayıcıya iletir.

#### Bu bölümün server.ts dosyası

Depodaki `server.ts` dosyası da projenin son hâlidir: devam soruları ve açılışta ısınma sonraki bölümlerde eklenecek. Bu bölümde şu temel hâli yazın:

```ts
import express from "express";
import cors from "cors";
import type { Request, Response, NextFunction } from "express";
import { config } from "./config.js";
import { answerQuestion } from "./rag/answer.js";
import { pool } from "./db/pool.js";

const MAX_QUESTION_LENGTH = 500;
const app = express();
app.use(cors({ origin: config.corsOrigin }));
app.use(express.json({ limit: "10kb" }));

app.get("/api/health", (_req, res) => {
    res.json({ status: "ok" });
});

app.post("/api/chat", async (req, res) => {
    const question = req.body?.question;
    if (typeof question !== "string") {
        res.status(400).json({ error: "Soru metin olmalıdır!" });
        return;
    }
    const cleanQuestion = question.trim();
    if (cleanQuestion.length === 0) {
        res.status(400).json({ error: "Soru boş olamaz!" });
        return;
    }
    if (cleanQuestion.length > MAX_QUESTION_LENGTH) {
        res.status(400).json({ error: `Soru en fazla ${MAX_QUESTION_LENGTH} karakter olabilir!` });
        return;
    }

    res.json(await answerQuestion(cleanQuestion));
});

// Hata yakalayıcı: ayrıntı terminale, kullanıcıya genel mesaj
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error(err);
    res.status(500).json({ error: "Şu anda cevap üretilemiyor, lütfen daha sonra tekrar deneyin." });
});

const server = app.listen(config.port, () => {
    console.log(`Sunucu çalışıyor: http://localhost:${config.port}`);
});

function shutdown(signal: NodeJS.Signals) {
    console.log(`\n${signal} alındı, sunucu kapatılıyor...`);
    server.close(() => {
        pool.end().finally(() => process.exit(0));
    });
    setTimeout(() => process.exit(1), 5000).unref();
}

process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
```

| Bileşen           | Açıklama                                                                                                                                                                            |
| ----------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CORS              | API'ye yalnızca `CORS_ORIGIN` adresinden (Angular arayüzü, `http://localhost:4200`) gelen tarayıcı isteklerine izin verilir. Herkese izin veren `*` güvenlik nedeniyle kullanılmadı |
| `express.json`    | İsteğin gövdesi `req.body` içine okunur. 10 KB'tan büyük istekler reddedilir                                                                                                        |
| `GET /api/health` | Modeli çağırmadan sunucunun çalıştığını gösterir                                                                                                                                    |
| `POST /api/chat`  | `{ "question": "..." }` alır, cevabı JSON olarak döndürür                                                                                                                           |
| Doğrulama         | `req.body` içeriğine güvenilmez. Soru metin değilse, boşsa ya da 500 karakterden uzunsa 400 döner                                                                                   |
| Hata yakalayıcı   | Ayrıntı yalnızca terminale yazılır, istemciye genel bir mesajla 500 döner. Böylece veritabanı adresi gibi iç bilgiler dışarı sızmaz                                                 |
| Düzgün kapatma    | `Ctrl + C` geldiğinde açık istekler tamamlanır ve veritabanı bağlantısı kapatılır. 5 saniyede kapanmazsa zorla sonlandırılır                                                        |

Sunucuyu başlatın (`backend/` klasöründe):

```powershell
npm run dev
```

`npm run dev` dosya değiştiğinde sunucuyu kendisi yeniden başlatır. Windows'ta `tsx watch` alt süreci doğrudan sonlandırdığı için düzgün kapatma mesajını görmek isterseniz `npm run start` kullanın.

Başka bir PowerShell penceresinde test edin:

```powershell
Invoke-RestMethod http://localhost:3000/api/health
```

Türkçe karakterli bir soruyu PowerShell 5.1'den gönderirken gövdenin UTF-8 baytlarına çevrilmesi gerekir:

```powershell
$body = '{"question":"Staj kaç iş günü?"}'
Invoke-RestMethod -Uri http://localhost:3000/api/chat -Method Post -ContentType "application/json; charset=utf-8" -Body ([System.Text.Encoding]::UTF8.GetBytes($body))
```

### Kontrol

| Kontrol                            | Beklenen                                                            |
| ---------------------------------- | ------------------------------------------------------------------- |
| `npm run ingest`                   | Her dosya için parça sayısı. İkinci çalıştırmada sayılar değişmiyor |
| `vector_dims` sorgusu              | `1024`                                                              |
| `npm run ask` ile staj sorusu      | Kaynaklı ve tam bir cevap                                           |
| `npm run ask` ile yemekhane sorusu | Sabit "bulunamadı" cümlesi                                          |
| `GET /api/health`                  | `{ "status": "ok" }`                                                |
| `POST /api/chat`                   | `ask` ile aynı cevap ve kaynaklar                                   |
| Boş soru (`{"question":""}`)       | 400 ve "Soru boş olamaz!"                                           |
| `.env` içinde `PORT=abc`           | Sunucu açılırken "geçersiz port" hatası                             |

### Cevap Kalitesinin İyileştirilmesi

Cevap kalitesini ölçmek için küçük bir test seti hazırlandı ve her değişiklikten sonra aynı sorular tekrar soruldu (regresyon testi).

| Kod | Soru                                                                           | Tür                     |
| --- | ------------------------------------------------------------------------------ | ----------------------- |
| T1  | Staja başlamadan önce hangi belgeleri hazırlamalıyım ve kime teslim etmeliyim? | Staj                    |
| T2  | Bütünleme sınavına kimler girebilir?                                           | Yönetmelik              |
| T3  | Yemekhane saat kaçta açılıyor?                                                 | Belgelerde olmayan soru |

İlk ayarlarla (1000 / 150, sayfalar boş satırla birleştirilmiş) T1'de 4 belgeden yalnızca ilk 2'si sayıldı. T2 ve T3 doğruydu. Arama her testte doğru belgeyi ilk sıraya getiriyordu, yani sorun aramada değildi.

#### Staj listesinin eksik verilmesi

Bu sorunu çözmek dört deneme sürdü:

| Deneme | Tahmin                                                                      | Yapılan değişiklik                                                        | Sonuç                                                   |
| ------ | --------------------------------------------------------------------------- | ------------------------------------------------------------------------- | ------------------------------------------------------- |
| 1      | Prompt modeli listeyi kısaltmaya yönlendiriyor                              | "Bütün maddeleri say" kuralı eklendi                                      | Değişmedi. Üstelik bütünleme cevabının anlamı kaydı     |
| 2      | Liste sayfa sınırında bölünüyor                                             | Sayfalar birleştirilip tek metin olarak okundu                            | Parça sayıları ve mesafeler aynı kaldı                  |
| 3      | Parça boyutu listeyi kesiyor                                                | Parça boyutu 1000 → 1500, örtüşme 150 → 300, getirilen parça sayısı 5 → 4 | Model 4 belgeyi saydı, ama liste hâlâ ikiye bölünüyordu |
| 4      | Sayfalar boş satırla birleştirildiği için sayfa geçişi bölme noktası oluyor | Sayfalar `\n\n` yerine `\n` ile birleştirildi                             | **Çözüldü**                                             |

Her denemeden sonra ilgili belgenin parçalarına doğrudan bakıldı:

```powershell
docker exec -it cu_ceng_postgres psql -U cuceng -d cu_ceng_chatbot -c "SELECT length(content), left(content, 80), right(content, 80) FROM chunks WHERE metadata->>'source' = 'internship-important.pdf';"
```

**Asıl neden:** Belge bir web sayfasından yazdırıldığı için tarayıcı listeyi iki sayfaya bölmüştü. İlk sayfa yaklaşık 920 karakterdi, ikinci sayfa ise hiç boş satır içermeyen tek bir uzun paragraf olarak çıkıyordu. Parçalayıcı önce paragraf boşluklarından böldüğü için sayfa geçişi tercih edilen bölme noktası oldu ve liste tam oradan kesildi. Sorun, büyük parça boyutu ile sayfaların tek satır sonuyla birleştirilmesi birlikte uygulanınca çözüldü.

#### Prompt'a kural eklemenin sınırı

Bir başka denemede prompt'a dağınık bilgiyi birleştirme, bir sınıfın iki yarıyıldan oluştuğu ve özel adların aynen yazılması gibi kurallar eklenerek kural sayısı 9'a çıkarıldı. Sonuç daha kötü oldu: eklenen kuralların hiçbiri hedeflenen sorunu çözmedi ve biri doğru çalışan bütünleme cevabını bozdu. 4 milyar parametreli modelin kural sayısı arttıkça kurallara daha az uyduğu görüldü ve 5 kurallı prompt'a geri dönüldü. Bu bulgu projenin geri kalanında da yol gösterdi: modelin uygulayamadığı işler prompt'a kural eklenerek değil, kodla çözüldü (bkz. Arama ve Cevap Üretimi).

### Verilen Kararlar

| Karar                   | Seçim                                              | Gerekçe                                                                  |
| ----------------------- | -------------------------------------------------- | ------------------------------------------------------------------------ |
| PDF okuma               | Sayfalar tek satır sonuyla birleştirilip tek metin | Web sayfalarından yazdırılan PDF'lerde sayfa sınırları listeleri bölüyor |
| Parçalama               | 1500 karakter, 300 örtüşme                         | Liste ve başlıkların aynı parçada kalması                                |
| Getirilen parça sayısı  | 4                                                  | 4096 token bağlam sınırında kalmak, küçük modelin dikkatini dağıtmamak   |
| Sorgu vektörü           | Talimat önekiyle                                   | Kısa soru ile uzun belge arasındaki farkı dengelemek                     |
| Prompt                  | 5 kural                                            | Uzun prompt küçük modelde daha kötü sonuç verdi                          |
| Belgede olmayan sorular | Mesafe eşiği 0,6                                   | Modeli çağırmadan hızlı ve kesin reddetme                                |
| Bellekte kalma süresi   | 30 dakika                                          | Soğuk başlangıçları azaltmak                                             |
| Web çatısı              | Express 5                                          | Yaygın olması, async hataları kendisi yakalaması                         |
| CORS                    | Yalnızca arayüzün adresi                           | Güvenlik                                                                 |

### Karşılaşılan Sorunlar ve Çözümleri

| Sorun                                                    | Neden                                                                 | Çözüm                                                                         |
| -------------------------------------------------------- | --------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| Staj listesi eksik cevaplandı                            | Parça boyutu ve sayfaların birleştirilme şekli                        | 1500 / 300 parçalama ve tek satır sonuyla birleştirme                         |
| Prompt'a eklenen kural doğru bir cevabı bozdu            | Küçük model kural sayısı arttıkça zorlanıyor                          | Prompt kısa tutuldu                                                           |
| Soru betiğe kelime kelime bölünmüş geldi                 | Windows'ta npm argümanları bölüyor                                    | `process.argv.slice(2).join(" ")`                                             |
| `Property 'input_tokens' does not exist on type 'never'` | LangChain'de `usage_metadata` alanı ChatOllama için `never` görünüyor | Token sayısı `response_metadata.prompt_eval_count` alanından alındı           |
| `ReferenceError: pages is not defined`                   | Değişkenin adı değiştirilirken diğer kullanımları güncellenmedi       | VS Code'da yeniden adlandırma için F2, çalıştırmadan önce `npm run typecheck` |
| `response_metadata` alanlarında tip hatası               | Alanların tipi `unknown`                                              | `typeof ... === "number"` kontrolü                                            |
| İsteğe bağlı alanlarda tip hatası                        | `exactOptionalPropertyTypes` açık                                     | İsteğe bağlı alanların tipine `undefined` da yazıldı                          |
| PowerShell'de Türkçe karakterler bozuk                   | PowerShell 5.1 dosyaları UTF-8 okumuyor                               | `Get-Content -Encoding UTF8`                                                  |
| Türkçe karakterli SQL sorgusu eşleşmedi                  | PowerShell, Docker'a giden komutlarda Türkçe karakterleri bozabiliyor | Sorgularda ASCII karakter kullanın                                            |

### Öğrenilen Kavramlar

* **Parçalama (chunking) ve örtüşme (overlap):** Metnin aranabilir parçalara bölünmesi ve parçalar arasında ortak metin bırakılması.
* **Asimetrik arama ve talimat öneki:** Kısa soru ile uzun belge arasındaki farkı soruya eklenen bir görev tanımıyla dengelemek.
* **Cosine mesafesi:** 0 anlamca aynı, değer büyüdükçe metinler uzaklaşır.
* **Top-k dengesi:** Az parça doğru bilgiyi kaçırabilir, çok parça bağlam sınırını doldurur ve küçük modelin dikkatini dağıtır.
* **Grounding ve reddetme:** Modelin yalnızca verilen kaynaklara dayanması ve bilgi yoksa sabit bir cümleyle reddetmesi.
* **Tekrar çalıştırılabilirlik (idempotency):** Aynı işlemi tekrar yapmanın sonucu değiştirmemesi.
* **Regresyon testi ve kök neden analizi:** Her değişiklikten sonra eski testleri tekrar çalıştırmak, ilk tahmin tutmayınca verinin kendisine bakmak.
* **Middleware, CORS ve HTTP durum kodları:** İsteklerin sırayla işlenmesi, tarayıcının yalnızca izin verilen adreslerden gelen isteklere izin vermesi, 200 / 400 / 404 / 500.

### Sonraki Bölüm

Soru-cevap sistemi artık bir HTTP API üzerinden kullanılabiliyor. Sohbet Arayüzü bölümünde bu API'yi kullanan bir Angular sohbet ekranı geliştireceksiniz.
