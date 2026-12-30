# ⚙️ Kurulum

Bu bölümde projenin geliştirileceği ortam hazırlanmaktadır: klasör yapısı ve Git deposu, yerel dil modelleri, PostgreSQL + pgvector veritabanı, TypeScript backend iskeleti ve ortam değişkenleri. Bölümün sonunda backend, LangChain.js aracılığıyla her iki modelle de konuşabiliyor olacak.

Başlamadan önce Giriş sayfasındaki programları kurmuş olmanız gerekir.

### 1. Proje Klasörlerini Oluşturun

Projenin bütün parçaları tek bir kök klasörde, tek bir Git deposunda durur.

```powershell
mkdir cu-ceng-chatbot
cd cu-ceng-chatbot
mkdir backend
mkdir data\raw
```

`frontend/` klasörünü şimdi oluşturmayın. Onu Sohbet Arayüzü bölümünde Angular CLI oluşturacak.

### 2. Git Deposunu Başlatın

Kök klasörde bir Git deposu oluşturun:

```powershell
git init
```

Ardından kök klasöre bir `.gitignore` dosyası ekleyin. Bu dosya; paket klasörlerini, derleme çıktılarını, şifre içeren `.env` dosyalarını ve taranan verilerin tutulduğu `data/` klasörünü depo dışında bırakır.

```gitignore
node_modules/
dist/
.env

.angular/

*.log
npm-debug.log*

Thumbs.db
Desktop.ini
.DS_Store

data/
```

Tam dosya: [`.gitignore`](https://github.com/AlimenurAkoz/cu-ceng-chatbot/blob/main/.gitignore)

> **Neden `data/` depoya girmiyor?** Bu klasördeki dosyalar `npm run crawl` komutuyla her zaman yeniden üretilebilir. Ayrıca yönetmelik PDF'i gibi elle indirilen belgeleri içerir. Depoya yalnızca kod girer.

GitHub'da bir depo açtıktan sonra yerel depoyu ona bağlayabilirsiniz:

```powershell
git add .
git commit -m "Proje iskeleti"
git remote add origin <depo-adresi>
git branch -M main
git push -u origin main
```

### 3. Dil Modellerini İndirin

Projede iki model kullanılır. İkisi de Ollama ile bilgisayarınızda çalışır.

| Model                  | Görevi                                 | Neden bu model?                                                                                                                                                                                                                                      |
| ---------------------- | -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `qwen3:4b-instruct`    | Cevabı yazan sohbet modeli             | 4 GB ekran kartı belleğine uygun boyutta ve Türkçe destekliyor. `instruct` sürümünde, `qwen3:4b` sürümündeki kapatılamayan "düşünme" modu yok. Bu mod kısa sorulara bile uzun, İngilizce bir iç akıl yürütme yazdırıyor ve cevabı çok yavaşlatıyordu |
| `qwen3-embedding:0.6b` | Metni vektöre çeviren embedding modeli | Belgeler ve sorular Türkçe olduğu için İngilizce odaklı modeller yerine çok dilli bir model seçildi                                                                                                                                                  |

Modelleri indirin:

```powershell
ollama pull qwen3:4b-instruct
ollama pull qwen3-embedding:0.6b
ollama list
```

Sohbet modelini kısaca deneyin:

```powershell
ollama run qwen3:4b-instruct
```

Bir soru yazın, cevap geldikten sonra `/bye` yazarak çıkın. Modelin ekran kartında mı yoksa işlemcide mi çalıştığını görmek için PowerShell'e dönüp şunu çalıştırın:

```powershell
ollama ps
```

Geliştirme bilgisayarında (4 GB VRAM) sohbet modelinin %66'sı ekran kartında, %34'ü işlemcide çalışıyordu.

Embedding modelinin 1024 boyutlu vektör ürettiğini Ollama API'sine doğrudan istek göndererek kontrol edin:

```powershell
$r = Invoke-RestMethod -Uri http://localhost:11434/api/embed -Method Post -ContentType 'application/json' -Body '{"model":"qwen3-embedding:0.6b","input":"deneme"}'
$r.embeddings[0].Count
```

Çıktı `1024` olmalı.

### 4. Veritabanını Kurun

Belge parçaları ve vektörleri PostgreSQL'de, pgvector eklentisiyle saklanır. pgvector benzerlik aramasını veritabanının içinde yaptığı için veri miktarı arttığında da hızlı çalışır. PostgreSQL bilgisayara ayrıca kurulmaz; Docker Compose ile bir container içinde çalışır. Böylece ortam başka bir bilgisayarda aynı şekilde kurulabilir.

#### 4.1 Veritabanı bilgilerini yazın

Kök klasörde `.env.example` adında bir şablon oluşturun ve depoya ekleyin:

```dotenv
POSTGRES_USER=
POSTGRES_PASSWORD=
POSTGRES_DB=
```

Bu dosyayı `.env` adıyla kopyalayıp doldurun. Bu dokümandaki komutlarda kullanıcı adı `cuceng`, veritabanı adı `cu_ceng_chatbot` olarak geçer:

```dotenv
POSTGRES_USER=cuceng
POSTGRES_PASSWORD=kendi-sifreniz
POSTGRES_DB=cu_ceng_chatbot
```

`.env` dosyası `.gitignore` sayesinde depoya girmez. Depoya yalnızca değerleri boş olan `.env.example` şablonu girer.

#### 4.2 Docker Compose dosyasını oluşturun

Kök klasörde `docker-compose.yml` dosyasını oluşturun:

```yaml
services:
  db:
    image: pgvector/pgvector:pg18
    container_name: cu_ceng_postgres
    restart: unless-stopped
    ports:
      - "5434:5432"
    environment:
      POSTGRES_USER: ${POSTGRES_USER}
      POSTGRES_PASSWORD: ${POSTGRES_PASSWORD}
      POSTGRES_DB: ${POSTGRES_DB}
    volumes:
      - pgdata:/var/lib/postgresql

volumes:
  pgdata:
```

Tam dosya: [`docker-compose.yml`](https://github.com/AlimenurAkoz/cu-ceng-chatbot/blob/main/docker-compose.yml)

| Ayar                            | Açıklama                                                                                                                                                                                                                                                                                     |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `image: pgvector/pgvector:pg18` | pgvector eklentisi kurulu PostgreSQL 18 imajı                                                                                                                                                                                                                                                |
| `ports: "5434:5432"`            | Bilgisayarın 5434 portu container'ın 5432 portuna yönlendirilir. Geliştirme bilgisayarında 5432 ve 5433 başka projelerin veritabanlarınca kullanıldığı için 5434 seçildi. Sizde 5432 boşsa onu da kullanabilirsiniz, ama `DATABASE_URL` içindeki portu da aynı şekilde değiştirmeniz gerekir |
| `${POSTGRES_USER}` vb.          | Değerler kökteki `.env` dosyasından okunur                                                                                                                                                                                                                                                   |
| `volumes: pgdata`               | Container silinse bile veriler kaybolmaz                                                                                                                                                                                                                                                     |
| `restart: unless-stopped`       | Siz durdurmadıkça container kapanırsa yeniden başlar                                                                                                                                                                                                                                         |

#### 4.3 Veritabanını başlatın

Kök klasörde:

```powershell
docker compose up -d
docker compose ps
```

`cu_ceng_postgres` container'ının durumu `running` olmalı. Bir sorun olursa çıktılara bakın:

```powershell
docker compose logs db
```

#### 4.4 pgvector eklentisini açın

```powershell
docker exec -it cu_ceng_postgres psql -U cuceng -d cu_ceng_chatbot -c "CREATE EXTENSION IF NOT EXISTS vector;"
docker exec -it cu_ceng_postgres psql -U cuceng -d cu_ceng_chatbot -c "SELECT extversion FROM pg_extension WHERE extname = 'vector';"
```

İkinci komut eklentinin sürümünü yazmalı (geliştirme sırasında 0.8.7 idi).

> **İpucu:** PowerShell, Docker'a gönderilen komutlardaki Türkçe karakterleri bozabilir. `psql` ile yazacağınız SQL komutlarında Türkçe karakter kullanmamaya çalışın.

### 5. Backend Projesini Oluşturun

`backend/` klasöründe bir Node.js projesi başlatın ve TypeScript araçlarını kurun:

```powershell
cd backend
npm init -y
npm install -D typescript tsx @types/node@24
npx tsc --init
```

| Paket            | Görevi                                                                          |
| ---------------- | ------------------------------------------------------------------------------- |
| `typescript`     | Tip kontrolü (`tsc`)                                                            |
| `tsx`            | TypeScript dosyalarını derlemeden doğrudan çalıştırır                           |
| `@types/node@24` | Node.js tipleri. Kullanılan Node.js sürümüyle uyumlu olsun diye 24'e sabitlendi |

npm, `tsx` paketinin bağımlılığı olan `esbuild` için kurulum betiğinin onay beklediğini söyleyebilir. Bu, onaylanmamış kurulum betiklerini işaretleyen bir güvenlik özelliği. Paketi inceleyip onaylayın:

```powershell
npm install-scripts ls
npm install-scripts approve esbuild
```

#### 5.1 package.json

`package.json` dosyasına iki şey ekleyin: modül sistemi olarak ESM seçmek için `"type": "module"` satırı ve projenin komutları (`scripts`). Komutların bazıları sonraki bölümlerde oluşturulacak dosyaları çalıştırır; şimdiden eklemenizde sakınca yok.

```json
"type": "module",
"scripts": {
  "hello": "tsx --env-file=.env src/scripts/hello-ollama.ts",
  "ingest": "tsx --env-file=.env src/scripts/ingest.ts",
  "crawl": "tsx --env-file=.env src/scripts/crawl.ts",
  "ask": "tsx --env-file=.env src/scripts/ask.ts",
  "typecheck": "tsc --noEmit",
  "dev": "tsx watch --env-file=.env src/server.ts",
  "start": "tsx --env-file=.env src/server.ts"
}
```

| Komut          | Ne yapar                                                         | Bölüm                   |
| -------------- | ---------------------------------------------------------------- | ----------------------- |
| `hello`        | Model bağlantı testi                                             | Kurulum                 |
| `ingest`       | `data/raw/` klasöründeki belgeleri indeksler                     | Belge İndeksleme        |
| `ask`          | Terminalden tek soru sorar                                       | Belge İndeksleme        |
| `dev`, `start` | API sunucusunu başlatır (`dev` dosya değişince yeniden başlatır) | Belge İndeksleme        |
| `crawl`        | Bütün kaynakları tarar ve indeksler                              | Veri Toplama ve sonrası |
| `typecheck`    | Kodu çalıştırmadan tip kontrolü yapar                            | Her bölüm               |

`--env-file=.env` seçeneği, Node.js'in `.env` dosyasını kendisinin okumasını sağlar. Bu yüzden `dotenv` gibi ayrı bir pakete gerek yoktur.

Tam dosya: [`backend/package.json`](https://github.com/AlimenurAkoz/cu-ceng-chatbot/blob/main/backend/package.json)

#### 5.2 tsconfig.json

`npx tsc --init` komutunun oluşturduğu dosyada şu ayarları kontrol edin:

```jsonc
"rootDir": "./src",
"outDir": "./dist",
"module": "nodenext",
"target": "esnext",
"types": ["node"],
"strict": true,
"noUncheckedIndexedAccess": true,
"exactOptionalPropertyTypes": true,
"verbatimModuleSyntax": true,
"skipLibCheck": true
```

| Ayar                                                               | Açıklama                                                                                                                                             |
| ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `module: nodenext`                                                 | Node.js'in ESM kurallarını uygular. Bu yüzden kod içindeki import'larda dosya uzantısı `.js` olarak yazılır (`import { config } from "./config.js"`) |
| `types: ["node"]`                                                  | `tsc --init` boş bir `"types": []` üretiyor. Bu hâliyle `process` gibi Node.js adları tanınmaz                                                       |
| `strict`, `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` | Sıkı tip kontrolü. Örneğin bir diziden okunan değerin `undefined` olabileceğini hesaba katmanızı zorunlu kılar                                       |
| `verbatimModuleSyntax`                                             | Yalnızca tip olarak kullanılan import'ların `import type` ile yazılmasını ister                                                                      |

Tam dosya: [`backend/tsconfig.json`](https://github.com/AlimenurAkoz/cu-ceng-chatbot/blob/main/backend/tsconfig.json)

### 6. Ortam Değişkenlerini Tanımlayın

Şifreler ve bilgisayardan bilgisayara değişen ayarlar koda yazılmaz, `backend/.env` dosyasında tutulur. `backend/` klasöründe `.env.example` adında bir şablon oluşturun:

```dotenv
OLLAMA_BASE_URL=
CHAT_MODEL=
EMBED_MODEL=

# kökteki .env ile aynı kullanıcı/şifre/veritabanı olmalı
DATABASE_URL=

PORT=
CORS_ORIGIN=
```

Bu dosyayı `.env` adıyla kopyalayıp doldurun:

```dotenv
OLLAMA_BASE_URL=http://localhost:11434
CHAT_MODEL=qwen3:4b-instruct
EMBED_MODEL=qwen3-embedding:0.6b

DATABASE_URL=postgresql://cuceng:kendi-sifreniz@localhost:5434/cu_ceng_chatbot

PORT=3000
CORS_ORIGIN=http://localhost:4200
```

| Değişken                    | Açıklama                                                                                                                                                                                                          |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `OLLAMA_BASE_URL`           | Ollama'nın adresi                                                                                                                                                                                                 |
| `CHAT_MODEL`, `EMBED_MODEL` | Kullanılacak modellerin adları                                                                                                                                                                                    |
| `DATABASE_URL`              | Veritabanı bağlantı adresi. Kullanıcı adı, şifre ve veritabanı adı kökteki `.env` ile aynı olmalı. Backend Docker'ın dışında çalıştığı için port, container'ın iç portu (5432) değil, dışarıya açılan port (5434) |
| `PORT`                      | API sunucusunun portu (Belge İndeksleme bölümünde kullanılacak)                                                                                                                                                   |
| `CORS_ORIGIN`               | API'ye istek atmasına izin verilen arayüz adresi (Sohbet Arayüzü bölümünde kullanılacak)                                                                                                                          |

`PORT` ve `CORS_ORIGIN` henüz kullanılmıyor, ama ayar dosyası açılışta bütün değişkenleri kontrol ettiği için şimdiden doldurulmaları gerekir.

#### 6.1 config.ts

Ortam değişkenlerini okuyan `src/config.ts` dosyasını oluşturun. Bu modül, eksik ya da hatalı bir ayar olduğunda programı daha başlarken anlaşılır bir mesajla durdurur (fail fast). Böylece hata, bir istek geldiğinde değil, program açılırken görülür.

```ts
function requireEnv(name: string): string {
    const value = process.env[name]?.trim();
    if (!value) {
        throw new Error(`${name} .env dosyasında tanımlı değil veya boş`);
    }
    return value;
}

export const config = {
    ollamaBaseUrl: requireUrl("OLLAMA_BASE_URL"),
    chatModel: requireEnv("CHAT_MODEL"),
    embedModel: requireEnv("EMBED_MODEL"),
    databaseUrl: requireEnv("DATABASE_URL"),
    port: requirePort("PORT"),
    corsOrigin: requireUrl("CORS_ORIGIN"),
};
```

* `requireEnv`: Değişken yoksa, boşsa ya da sadece boşluktan oluşuyorsa hata verir.
* `requireUrl`: Değerin geçerli bir adres olup olmadığını `new URL()` ile kontrol eder.
* `requirePort`: Değerin 1 ile 65535 arasında bir tam sayı olup olmadığını kontrol eder.

`DATABASE_URL` şifre içerdiği için hiçbir hata mesajında değeri yazdırılmaz.

Tam dosya: [`backend/src/config.ts`](https://github.com/AlimenurAkoz/cu-ceng-chatbot/blob/main/backend/src/config.ts)

### 7. LangChain.js ile Modellere Bağlanın

RAG akışının parçaları (metni bölmek, embedding üretmek, vektör deposu, model çağrısı) için LangChain.js kullanılır. Bu bölümde yalnızca modellere bağlanmak için gereken paketleri kurun; diğer paketler ihtiyaç duyulduğu bölümde kurulacak.

`backend/` klasöründe:

```powershell
npm install @langchain/core @langchain/ollama
npm ls @langchain/core
```

`npm ls` çıktısında `@langchain/core` paketinin tek bir sürümü görünmeli. Bütün `@langchain/*` paketleri aynı çekirdek sürümünü paylaşmak zorundadır (peer dependency).

#### 7.1 Bağlantı testi

`src/scripts/hello-ollama.ts` dosyasını oluşturun. Betik iki şeyi dener:

1. `ChatOllama` ile modele bir sistem mesajı ve bir soru gönderir, cevabı, süreyi ve token kullanımını yazar.
2. `OllamaEmbeddings` ile bir sorgunun (`embedQuery`) ve iki belgenin (`embedDocuments`) vektörünü üretir ve boyutlarının 1024 olduğunu kendisi kontrol eder.

```ts
const chat = new ChatOllama({
    model: config.chatModel,
    baseUrl: config.ollamaBaseUrl,
    temperature: 0,
});

const reply = await chat.invoke([
    ["system", "Her zaman Türkçe ve tek cümleyle cevap ver."],
    ["human", "Kendini tanıtır mısın?"],
]);
```

Tam dosya: [`backend/src/scripts/hello-ollama.ts`](https://github.com/AlimenurAkoz/cu-ceng-chatbot/blob/main/backend/src/scripts/hello-ollama.ts)

`temperature: 0` modelin her seferinde en olası cevabı vermesini sağlar. Kaynaklara dayalı bir asistanda yaratıcılık değil tutarlılık istendiği için projenin her yerinde bu değer kullanılır.

Betiği çalıştırın:

```powershell
npm run hello
```

### Kontrol

Bu bölümü tamamladığınızda şunların hepsi çalışıyor olmalı:

| Kontrol              | Komut                            | Beklenen                                                     |
| -------------------- | -------------------------------- | ------------------------------------------------------------ |
| Modeller indirildi   | `ollama list`                    | İki model listede                                            |
| Veritabanı çalışıyor | `docker compose ps` (kökte)      | `cu_ceng_postgres` durumu `running`                          |
| pgvector açık        | `SELECT extversion ...` komutu   | Bir sürüm numarası                                           |
| Tip kontrolü         | `npm run typecheck` (`backend/`) | Hata yok                                                     |
| Model bağlantısı     | `npm run hello` (`backend/`)     | Türkçe tek cümlelik bir cevap ve `✅ Boyut kontrolleri geçti` |

Ayar dosyasının hataları gerçekten yakaladığını görmek için `.env` dosyasında bir değeri geçici olarak silip `npm run hello` çalıştırın. Program, hangi değişkenin eksik olduğunu yazarak durmalı. Değeri geri koymayı unutmayın.

### Ölçümler

İlk çalıştırmada model belleğe yüklendiği için cevap uzun sürer, sonraki çalıştırmalar çok daha hızlıdır:

| Ölçüm                                  | İlk çalıştırma | İkinci çalıştırma    |
| -------------------------------------- | -------------- | -------------------- |
| Sohbet çağrısı toplam süre             | 12,3 sn        | 1,1 sn               |
| Model yükleme süresi (`load_duration`) | 11,2 sn        | 0,02 sn              |
| Cevap üretim hızı                      | -              | yaklaşık 31 token/sn |
| Embedding (tek sorgu)                  | 6,6 sn         | 31 ms                |

Ollama, kullanılmayan modelleri varsayılan olarak 5 dakika sonra bellekten çıkarır. Bu yüzden ilerideki bölümlerde modellerin bellekte kalma süresi 30 dakikaya çıkarılacak ve sunucu açılırken modeller önceden belleğe yüklenecek (ısınma). Aynı metin için her seferinde aynı vektörün üretildiği de görüldü, yani embedding işlemi belirlenimci (deterministic).

### Verilen Kararlar

| Karar                | Seçim                                 | Gerekçe                                                                                   |
| -------------------- | ------------------------------------- | ----------------------------------------------------------------------------------------- |
| Dil modeli altyapısı | Bulut API yerine yerel Ollama         | Kullanım sınırı yok, veriler bilgisayardan çıkmıyor                                       |
| Sohbet modeli        | `qwen3:4b-instruct`                   | Donanıma uygun boyut, düşünme modu yok                                                    |
| Embedding modeli     | `qwen3-embedding:0.6b`                | Çok dilli, Türkçe destekli                                                                |
| Vektör saklama       | PostgreSQL + pgvector                 | Arama veritabanının içinde yapılıyor, veri büyüdüğünde de hızlı                           |
| Veritabanı kurulumu  | Docker Compose, kalıcı volume         | Tekrar kurulabilir ortam, verinin korunması                                               |
| RAG kütüphanesi      | LangChain.js                          | Hazır ve test edilmiş bileşenler, Ollama ve pgvector için resmî paketler, yaygın kullanım |
| Modül sistemi        | ESM (`"type": "module"`)              | Node.js'in güncel modül sistemi                                                           |
| Ayarlar              | `.env` + `.env.example` + `config.ts` | Şifrelerin depoya girmemesi, hatalı ayarın açılışta yakalanması                           |
| Paket kurulumu       | İhtiyaç duyulduğu bölümde             | Her bölümde neyin neden kurulduğunun açık olması                                          |

### Karşılaşılan Sorunlar ve Çözümleri

| Sorun                                                       | Sebep                                                                 | Çözüm                                                                         |
| ----------------------------------------------------------- | --------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `ENOENT ... package.json`                                   | npm komutu yanlış klasörde çalıştırıldı                               | npm komutlarını `backend/`, git ve docker komutlarını kök klasörde çalıştırın |
| `Cannot find name 'process'`                                | `tsc --init` boş bir `"types": []` ayarı üretiyor                     | `"types": ["node"]` yazın                                                     |
| `export ... in a CommonJS module`                           | `package.json` içinde `"type"` alanı yok                              | `"type": "module"` ekleyin                                                    |
| `.env: not found`                                           | Sadece `.env.example` oluşturulmuş                                    | Şablonu `.env` adıyla kopyalayıp doldurun                                     |
| `ollama ps` komutuna model cevap verdi                      | Komut modelin sohbet ekranına (`>>>`) yazıldı                         | `/bye` ile çıkıp PowerShell'de çalıştırın                                     |
| `Cannot index into a null array`                            | Birbirine bağlı PowerShell satırları tek satır hâlinde yapıştırıldı   | Satırları ayrı ayrı çalıştırın                                                |
| `git push: No configured push destination`                  | Uzak depo tanımlı değil                                               | `git remote add origin <depo-adresi>`                                         |
| `install-scripts not yet covered by allowScripts` (esbuild) | npm'in onaylanmamış kurulum betiklerini işaretleyen güvenlik özelliği | `npm install-scripts approve esbuild`                                         |
| `.env.example` dosyasında bozuk Türkçe karakterler          | PowerShell 5.1 dosyaları varsayılan olarak UTF-8 okumuyor             | `Get-Content .env.example -Encoding UTF8`                                     |
| `config.ts` derlenmedi (`',' expected`)                     | Nesne alanları arasında virgül eksik                                  | Virgülü ekleyin. Derleyici hatayı çoğunlukla bir sonraki satırda gösterir     |

### Öğrenilen Kavramlar

* **LangChain yapısı:** Bileşenler `invoke`, `stream` ve `batch` metotları olan `Runnable` yapısındadır.
* **Mesaj rolleri:** `system` kuralları, `human` kullanıcının sorusunu, `ai` modelin cevabını temsil eder. `invoke` düz metin değil, `AIMessage` nesnesi döndürür: metin `content`, token sayıları `usage_metadata`, sağlayıcıya ait bilgiler `response_metadata` alanındadır.
* **`embedQuery` ve `embedDocuments`:** Sorgular ve belgeler ayrı metotlarla vektöre çevrilir.
* **Peer dependency:** Bütün `@langchain/*` paketlerinin aynı `@langchain/core` sürümünü kullanması.
* **Soğuk ve sıcak başlangıç:** Modelin ilk istekte belleğe yüklenmesi süreyi ciddi şekilde artırır.
* **Fail fast:** Hatalı ayarın program başlarken yakalanması.

### Sonraki Bölüm

Ortam hazır. Belge İndeksleme bölümünde belgeleri metne çevirip parçalara bölecek, vektörleriyle birlikte veritabanına yazacak ve ilk soruyu terminalden soracaksınız.
