# 🏠 Giriş

Bu sayfada projeye başlamadan önce kurmanız gereken programlar, sistemin parçaları ve bu parçaların nasıl birlikte çalıştığı anlatılmaktadır. Sayfanın sonunda hazır kodu doğrudan çalıştırmak isteyenler için kısa bir yol da var.

### Gereksinimler

#### Donanım

Dil modeli ve embedding modeli kendi bilgisayarınızda çalışacağı için donanım, cevap süresini doğrudan etkiler. Proje şu bilgisayarda geliştirildi ve denendi:

| Bileşen         | Kullanılan                        |
| --------------- | --------------------------------- |
| Ekran kartı     | NVIDIA RTX 3050 Laptop, 4 GB VRAM |
| Bellek          | 32 GB RAM                         |
| İşletim sistemi | Windows, PowerShell 5.1           |

İki model 4 GB ekran kartı belleğine birlikte sığmadığı için sohbet modelinin bir kısmı işlemcide çalışır. Ekran kartı olmayan bir bilgisayarda da çalışır, ama cevaplar daha yavaş gelir.

> **Dizüstü bilgisayar kullanıyorsanız:** Ölçümleri ve demoyu bilgisayar prize bağlıyken ve Windows güç modu "En iyi performans" seçiliyken yapın. Pil modunda cevaplar 3-5 kat yavaşlar.

#### Kurulacak programlar

| Program                                                           | Sürüm              | Ne için                                              |
| ----------------------------------------------------------------- | ------------------ | ---------------------------------------------------- |
| [Node.js](https://nodejs.org)                                     | 24 (en az 24.15.0) | Backend, crawler ve Angular                          |
| [Angular CLI](https://angular.dev)                                | 22                 | Arayüz projesini oluşturmak ve çalıştırmak           |
| [Docker Desktop](https://www.docker.com/products/docker-desktop/) | Güncel sürüm       | PostgreSQL + pgvector veritabanı                     |
| [Ollama](https://ollama.com)                                      | Güncel sürüm       | Dil modeli ve embedding modelini yerelde çalıştırmak |
| [Git](https://git-scm.com)                                        | Güncel sürüm       | Sürüm kontrolü                                       |
| [VS Code](https://code.visualstudio.com)                          | Güncel sürüm       | Kod düzenleme (önerilen)                             |

Angular 22, Node.js 24 hattında en az 24.15.0 sürümünü istediği için Node.js sürümüne dikkat edin.

##### Kurulumu kontrol edin

Programları kurduktan sonra yeni bir PowerShell penceresi açın ve sürümleri kontrol edin:

```powershell
node -v
npm -v
docker --version
ollama --version
git --version
```

Her komut bir sürüm numarası yazmalı. `node -v` çıktısı `v24.15.0` ya da daha yeni olmalı.

Angular CLI'yi global olarak kurun ve sürümünü kontrol edin:

```powershell
npm install -g @angular/cli@22
ng version
```

PowerShell `ng` komutunu çalıştırmayı reddederse (betik çalıştırma izni hatası), şu komutla izin verin ve tekrar deneyin:

```powershell
Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned
```

#### Kullanılan modeller

Modeller Kurulum sayfasında indirilecek. Şimdilik ne işe yaradıklarını bilmeniz yeterli:

| Model                  | Görevi                                                                                                                                              |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `qwen3:4b-instruct`    | Sohbet modeli. Bulunan belge parçalarını okuyup cevabı yazar. 4 milyar parametreli, Türkçe destekli                                                 |
| `qwen3-embedding:0.6b` | Embedding modeli. Metni 1024 sayıdan oluşan bir vektöre çevirir. Anlamca yakın metinlerin vektörleri de birbirine yakındır, arama bu sayede yapılır |

Sohbet modelinin `instruct` sürümü bilerek seçildi. `qwen3:4b` sürümünde kapatılamayan bir "düşünme" modu var: model kısa sorulara bile uzun, İngilizce bir iç akıl yürütme yazıyor ve cevap çok yavaşlıyor.

#### Kullanılan başlıca paketler

Paketler ilgili sayfada kurulacak. Hepsi bir arada:

| Paket                                  | Nerede               | Ne için                                           |
| -------------------------------------- | -------------------- | ------------------------------------------------- |
| `express`, `cors`                      | backend              | HTTP API                                          |
| `@langchain/core`, `@langchain/ollama` | backend              | Modellerle konuşmak                               |
| `@langchain/textsplitters`             | backend              | Metni parçalara bölmek                            |
| `@langchain/pgvector`, `pg`            | backend              | PostgreSQL ve vektör deposu                       |
| `pdf-parse`                            | backend              | PDF'ten metin çıkarmak                            |
| `cheerio`                              | backend              | HTML'den bilgi ayıklamak                          |
| `tsx`, `typescript`                    | backend (geliştirme) | TypeScript'i doğrudan çalıştırmak ve tip kontrolü |

### Mimari

Kod yazmaya başlamadan önce sistemin parçalarını ve bu parçaların birbiriyle nasıl çalıştığını aklınızda tutmanız, her sayfada neyi neden yaptığınızı anlamanızı kolaylaştırır.

#### Parçalar

```
┌──────────────────────┐   POST /api/chat    ┌────────────────────────┐
│ Angular arayüzü      │ ──────────────────▶ │ Express API            │
│ (tarayıcı, 4200)     │ ◀────────────────── │ (backend, 3000)        │
│ sohbetler tarayıcıda │   cevap + kaynaklar └───┬──────────┬──────┬──┘
└──────────────────────┘                         │          │      │
                                    embedding +  │   SQL    │      │ JSON okuma
                                    cevap        ▼          ▼      ▼
                                   ┌──────────────┐ ┌───────────┐ ┌────────────────┐
                                   │ Ollama       │ │PostgreSQL │ │ data/crawled/  │
                                   │ (yerel model)│ │+ pgvector │ │ *.json         │
                                   └──────────────┘ └───────────┘ └────────────────┘
                                          ▲               ▲               ▲
                                          │ embedding     │ yazma         │ yazma
                                   ┌──────┴───────────────┴───────────────┴──────┐
                                   │ Crawler (npm run crawl)                       │
                                   │ bölüm sitesi, Bologna, ders programı,         │
                                   │ yönetmelik, takvim, AVESİS, YDY               │
                                   └───────────────────────────────────────────────┘
```

| Parça                     | Görevi                                                                                                                                |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| **Angular arayüzü**       | Kullanıcının soru sorduğu ekran. Soruyu ve son mesajları API'ye gönderir, cevabı ve kaynakları gösterir. Sohbetleri tarayıcıda saklar |
| **Express API**           | Soruyu doğrular, gerekirse yeniden yazar, cevabı üretir ve arayüze döndürür                                                           |
| **Ollama**                | İki modeli bilgisayarınızda çalıştırır: metni vektöre çeviren embedding modeli ve cevabı yazan sohbet modeli                          |
| **PostgreSQL + pgvector** | Belge parçalarını ve vektörlerini `chunks` tablosunda tutar. Vektör araması ve Türkçe kelime araması burada yapılır                   |
| **`data/crawled/*.json`** | Ders saatleri, hoca alanları, ders kataloğu ve yayınlar gibi kesin bilgiler. Kod bunları doğrudan okuyup süzer                        |
| **Crawler**               | Bütün kaynakları tarar, metne çevirir, veritabanına ve JSON dosyalarına yazar                                                         |

Arayüz yalnızca API ile konuşur. Crawler ile API birbirini hiç çağırmaz; ortak noktaları veritabanı ve JSON dosyalarıdır.

#### İki akış

Sistem iki ayrı akıştan oluşur.

##### 1. İndeksleme akışı

Kaynaklar değiştiğinde elle çalıştırılır (`npm run crawl`). Bilgiyi aramaya hazır hâle getirir.

1. Her kaynak taranır ve temiz metne çevrilir.
2. Metin 1500 karakterlik, 300 karakter örtüşen parçalara bölünür. Her parçanın başına belgenin başlığı eklenir.
3. Her parça embedding modeliyle 1024 boyutlu bir vektöre çevrilir.
4. Belgenin eski parçaları silinir, yenileri yazılır. Bu ikisi tek bir veritabanı işleminde (transaction) yapılır, böylece bir hata olursa belge yarım kalmaz.
5. Kodun doğrudan kullanacağı bilgiler JSON dosyalarına yazılır.

##### 2. Soru-cevap akışı

Her soruda çalışır.

1. Arayüz soruyu ve son 6 mesajı API'ye gönderir.
2. Soru bir devam sorusuysa ("Peki ne zaman?"), model önce onu tek başına anlaşılır bir soruya çevirir.
3. Soru bir değerlendirme istiyorsa ("Hoca iyi mi?") sabit bir cevap verilir.
4. Soru bir liste istiyorsa (alana göre hocalar, konuya göre dersler, bir hocanın yayınları) ya da ders yüküyle ilgiliyse cevabı kod JSON dosyalarından yazar.
5. Diğer sorularda veritabanında arama yapılır: anlamca yakın parçalar ve kelimeleri eşleşen parçalar bulunup birleştirilir.
6. Soru ders programı ya da takvimle ilgiliyse kod kesin bilgiyi süzüp en başa koyar.
7. Hiçbir parça ilgili değilse "bulunamadı" cevabı verilir, model çağrılmaz.
8. Değilse en iyi 4 parça kurallarla birlikte sohbet modeline verilir, model cevabı yazar.
9. Cevaptaki biçim hataları kodla temizlenir ve cevap kaynaklarıyla birlikte arayüze döner.

#### Üç cevap düzeyi

Projede 4 milyar parametreli küçük bir model kullanılıyor. Bu model bazı işlerde başarılı, bazılarında değil. Bu yüzden her soru türünde cevabı kimin yazacağı, modelin o türde testte gösterdiği başarıya göre seçildi:

| Düzey          | Örnek soru                                  | Cevabı kim yazar?                   |
| -------------- | ------------------------------------------- | ----------------------------------- |
| 1. Model       | Staj kaç iş günü?                           | Model, bulunan parçalardan          |
| 2. Kod + model | Salı 10:00'da hangi ders var?               | Kod ders saatini süzer, model yazar |
| 3. Kod         | Yapay zekâ alanında çalışan hocalar kimler? | Kod, model hiç çağrılmaz            |

İlk sayfalarda yalnızca 1. düzeyi kuracaksınız. 2. ve 3. düzey Arama ve Cevap Üretimi sayfasında eklenecek.

#### Sayfalar ve kurulan parçalar

| Sayfa                      | Kurulan parça                                                                   |
| -------------------------- | ------------------------------------------------------------------------------- |
| Kurulum                    | Ollama ve modeller, PostgreSQL + pgvector, backend iskeleti, ortam değişkenleri |
| Belge İndeksleme           | PDF okuma, parçalama, `chunks` tablosu, terminalden soru sorma, Express API     |
| Sohbet Arayüzü             | Angular arayüzü, devam soruları                                                 |
| Veri Toplama (Crawler)     | Bölüm sitesini tarayan crawler'ın ilk hâli, açılışta ısınma                     |
| Kaynakların Genişletilmesi | Bologna Bilgi Paketi                                                            |
| Yeni Kaynaklar             | Ders programı, yönetmelik, takvim, AVESİS, konum, hazırlık ve JSON dosyaları    |
| Arama ve Cevap Üretimi     | Hibrit arama, 2. ve 3. cevap düzeyleri, kapsam sınırı                           |
| Arayüzün Yenilenmesi       | Sohbet geçmişi, kenar çubuğu, kaynak kartçıkları                                |
| Testler ve Değerlendirme   | Test soruları ve beklenen sonuçlar                                              |

### Hazır Kodu Çalıştırma

Projeyi adım adım geliştirmek yerine hazır kodu çalıştırmak istiyorsanız, gereksinimleri kurduktan sonra şu adımları izleyin.

1. Depoyu indirin

```powershell
git clone https://github.com/AlimenurAkoz/cu-ceng-chatbot.git
cd cu-ceng-chatbot
```

2. Ortam değişkenlerini hazırlayın (bir kez)

Kökteki `.env.example` dosyasını `.env`, `backend/.env.example` dosyasını `backend/.env` olarak kopyalayın ve doldurun. Değerlerin ne anlama geldiği Kurulum sayfasında anlatılıyor. İki dosyadaki kullanıcı adı, şifre ve veritabanı adı aynı olmalı.

3. Veritabanını başlatın (kökte)

```powershell
docker compose up -d
```

4. Modelleri indirin (bir kez)

```powershell
ollama pull qwen3:4b-instruct
ollama pull qwen3-embedding:0.6b
```

5. Paketleri kurun (bir kez)

`backend/` klasöründe:

```powershell
npm install
```

`frontend/` klasöründe:

```powershell
npm install
```

6. Yönetmelik PDF'ini koyun (bir kez)

Eğitim-Öğretim ve Sınav Yönetmeliği'nin PDF'ini `data/raw/exam-regulations.pdf` olarak kaydedin. `data/` klasörü depoda olmadığı için bu dosyayı kendiniz eklemelisiniz (bkz. Yeni Kaynaklar).

7. Bütün kaynakları tarayın ve indeksleyin (`backend/` klasöründe)

```powershell
npm run crawl
```

Bu komut hem veritabanını hem de kodun okuduğu JSON dosyalarını oluşturur. Birkaç dakika sürer.

8. API sunucusunu başlatın (`backend/` klasöründe)

```powershell
npm run dev
```

Terminalde `Modeller hazır` mesajını gördüğünüzde sunucu soruya hazırdır.

9. Arayüzü başlatın (`frontend/` klasöründe, yeni bir terminalde)

```powershell
npm start
```

Tarayıcıda http://localhost:4200 adresini açın ve karşılama ekranındaki kartlardan birine tıklayın.

Hazırsanız Kurulum sayfasına geçin.
