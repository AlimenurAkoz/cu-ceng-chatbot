import { pool } from "../db/pool.js";
import { chatModel, embeddings } from "./models.js";
import { CALENDAR_URL } from "../crawler/fetchCalendar.js";
import { areaAnswer } from "./areas.js";
import { courseAnswer } from "./courses.js";
import { publicationAnswer } from "./publications.js";
import { scheduleContext } from "./schedule.js";
import { CHUNKS_TABLE } from "./vectorStore.js";

const TOP_K = 4;
const FETCH_K = 12;          // her iki aramadan da bu kadar aday çekilir
const MAX_PER_SOURCE = 2;    // aynı belgeden en fazla bu kadar parça
const RRF_K = 60;            // Reciprocal Rank Fusion sabiti (yaygın varsayılan)
const MAX_DISTANCE = 0.6;
const NOT_FOUND_ANSWER = "Bu sorunun cevabı bulunamadı. Detay için bölüm sekreterliğine veya danışman hocanıza danışabilirsiniz.";
const QUERY_INSTRUCTION = "Given a university student's question, retrieve relevant passages from official university and department documents that answer the question";
const SYSTEM_PROMPT = `Sen Sivas Cumhuriyet Üniversitesi Bilgisayar Mühendisliği bölümünün öğrenci asistanısın. Sadece "Kaynaklar" bölümündeki bilgilerle cevap ver.
Kurallar:
1. Kaynaklarda olmayan bilgiyi ekleme, tahmin yürütme.
2. Kaynaklar soruyu hiç cevaplamıyorsa sadece şunu yaz: "${NOT_FOUND_ANSWER}" Kısmen cevaplıyorsa bildiğin kısmı yaz, eksik kısım için "belgelerde bu bilgi yok" de.
3. Her bilginin sonuna kaynak numarasını [1] biçiminde yaz. Cevabın sonuna ayrıca kaynak listesi yazma.
4. Kısa ve doğrudan cevap ver: önce cevabın kendisi; çoğu soruda 2-5 cümle yeterlidir. Liste istenen sorularda listenin tamamını ver. Kaynağı nasıl okuduğunu anlatma, aynı bilgiyi tekrar etme.
5. Bir kural sadece belirli bölümler veya koşullar için geçerliyse ve bu bölümün o koşulu taşıdığı yazmıyorsa "Evet" veya "Hayır" ile başlama; kuralı koşuluyla aktar. Örnek: "Kaynaklara göre X olan bölümlerde Y zorunludur; bu bölümde X olup olmadığı belgelerde yer almıyor."
6. Terimler (öğrencinin kullandığı ifade → belgelerdeki karşılığı):
- "AGNO" veya "GANO" (Ağırlıklı Genel Not Ortalaması) = yönetmelikteki "GNO (Genel Not Ortalaması)". "ANO" (dönem/yarıyıl ortalaması) yönetmelikte ayrıca tanımlanmamıştır.
- "Devamsızlık sınırı" = yönetmelikteki devam zorunluluğu oranları; öğrenci bu oranların altına düşerse sınırı aşmış olur.
- Makine öğrenmesi, derin öğrenme ve yapay sinir ağları dersleri yapay zekâ alanındadır.
7. Türkçe ve düz metin yaz; *, ** veya # kullanma (madde için "- " kullanabilirsin).`;

/** Tarih soran kelimeler ve akademik takvimdeki olaylar: ikisi birlikte geçerse soru takvim sorusudur */
const DATE_INTENT = /ne zaman|tarih|hangi gün|kaçında|bitti mi|başl[ıa]|bit(iyor|er|ecek)|takvim/;
const CALENDAR_EVENT = /kay[ıi]t|kayd|final|bütünleme|sınav|sonuç|muafiyet|tek ders|ek sınav|danışman onay|dönem|derslere|dersler|tatil|yarıyıl/;
/** Hazırlık / İngilizce soruları Yabancı Diller Yüksekokulu takvimini, diğerleri Mühendislik Fakültesi takvimini kullanır */
const LANGUAGE_SCHOOL = /hazırlık|muafiyet|ingilizce|yabancı dil/;

/**
 * Takvim sorusunda ilgili takvim belgeleri doğrudan en başa konur.
 * (Aynı kelimeler yönetmelikte de geçtiği için aramada yönetmelik maddeleri takvimi geride bırakıyordu.)
 */
async function calendarRows(question: string): Promise<Row[]> {
    const q = question.toLocaleLowerCase("tr");
    if (!DATE_INTENT.test(q) || !CALENDAR_EVENT.test(q)) return [];
    const { rows } = await pool.query<Pick<Row, "content" | "metadata">>(
        `SELECT content, metadata FROM ${CHUNKS_TABLE} WHERE starts_with(metadata->>'source', $1) ORDER BY metadata->>'source'`,
        [CALENDAR_URL],
    );
    const wantLanguage = LANGUAGE_SCHOOL.test(q);
    return rows
        .filter((r) => r.metadata.source.includes("yabanc") === wantLanguage)
        .map((r) => ({ ...r, distance: 0, keyword: true, score: 1 }));
}

/** "Ders kaydı bitti mi?" gibi sorular için modele bugünün tarihi verilir (Türkiye saati) */
const today = () =>
    new Intl.DateTimeFormat("tr-TR", { day: "numeric", month: "long", year: "numeric", weekday: "long", timeZone: "Europe/Istanbul" })
        .format(new Date());

/** Kaynak kitap sorularına model yerine kod ekler (modele bırakınca alakasız cevaplara da yazıyordu) */
const BOOK_QUESTION = /kitap|kaynak|ders not/i;
const BOOK_NOTE =
    "Bu liste Bologna bilgi paketinden alınmıştır ve güncel olmayabilir; güncel kaynaklar için dersin öğretim elemanına danışın.";

/** Küçük modelin tutarlı yapamadığı biçim kurallarını kodla uygular */
function cleanAnswer(text: string): string {
    let answer = text
        .replace(/\*\*/g, "")                                         // kalın yazı işaretleri
        .replace(/[\u3400-\u9fff]+/g, "")                               // modelin araya kaçırdığı Çince karakterler
        .replace(/^[ \t]*Kaynak(lar)?[ \t]*:[ \t]*(\[\d+\][, \t]*)+$/gim, "") // "Kaynaklar: [1], [2]" satırları
        .replace(/\n\s*Kaynak(lar)?\s*:\s*(\n\s*[[(].*)*\s*$/i, "")    // sondaki "Kaynaklar:" + "[1] ..." bloğu
        .trim();
    // "Bulunamadı" cümlesi başka metinle birlikte geldiyse: geriye gerçek bir cevap kalıyorsa cümleyi çıkar,
    // sadece "[1]" gibi kaynak numaraları kalıyorsa cevap aslında "bulunamadı"dır
    if (answer !== NOT_FOUND_ANSWER && answer.includes(NOT_FOUND_ANSWER)) {
        const rest = answer.replace(NOT_FOUND_ANSWER, "").trim();
        answer = /\p{L}{3,}/u.test(rest) ? rest : NOT_FOUND_ANSWER;
    }
    return answer.replace(/\n{3,}/g, "\n\n");
}

/**
 * Hibrit arama: vektör (anlam) + Türkçe tam metin (kelime) aramaları RRF ile birleştirilir.
 * Kelime tarafında yaygın kelimelerin ağırlığı düşük, nadir kelimelerinki (CC, devamsızlık) yüksektir (IDF).
 * "zekâ" ile "zeka" aynı sayılsın diye şapkalı harfler sadeleştirilir.
 */
const HYBRID_SQL = `
WITH terms AS (
    SELECT DISTINCT lexeme FROM unnest(to_tsvector('turkish', translate($2, 'âîûÂÎÛ', 'aiuAIU')))
    WHERE length(lexeme) > 1
), docs AS (
    SELECT id, to_tsvector('turkish', translate(content, 'âîûÂÎÛ', 'aiuAIU')) AS tsv FROM ${CHUNKS_TABLE}
), df AS (
    SELECT t.lexeme, count(*) AS n
    FROM terms t JOIN docs d ON d.tsv @@ quote_literal(t.lexeme)::tsquery
    GROUP BY t.lexeme
), kw AS (
    SELECT d.id,
           row_number() OVER (ORDER BY sum(ln(((SELECT count(*) FROM ${CHUNKS_TABLE}) + 1.0) / (df.n + 0.5))) DESC) AS r
    FROM docs d JOIN df ON d.tsv @@ quote_literal(df.lexeme)::tsquery
    GROUP BY d.id
    ORDER BY r
    LIMIT $3
), vec AS (
    SELECT id, row_number() OVER (ORDER BY embedding <=> $1::vector) AS r
    FROM ${CHUNKS_TABLE}
    ORDER BY embedding <=> $1::vector
    LIMIT $3
)
SELECT c.content, c.metadata,
       (c.embedding <=> $1::vector)::float8 AS distance,
       (kw.id IS NOT NULL) AS keyword,
       (COALESCE(1.0 / (${RRF_K} + vec.r), 0) + COALESCE(1.0 / (${RRF_K} + kw.r), 0))::float8 AS score
FROM ${CHUNKS_TABLE} c
LEFT JOIN vec ON vec.id = c.id
LEFT JOIN kw ON kw.id = c.id
WHERE vec.id IS NOT NULL OR kw.id IS NOT NULL
ORDER BY score DESC, distance ASC`;

interface Row {
    content: string;
    metadata: { source: string; title?: string; page?: number };
    distance: number;
    keyword: boolean;
    score: number;
}

export interface Source {
    source: string;
    title?: string | undefined;
    page?: number | undefined;
    distance: number;
}
export interface AnswerResult {
    answer: string;
    /** Model "bulunamadı" dediyse true; arayüz bu durumda kaynak listesini göstermez */
    notFound: boolean;
    sources: Source[];
    searchMs: number;
    answerMs: number;
    inputTokens?: number | undefined;
}

export async function answerQuestion(question: string): Promise<AnswerResult> {
    const start = performance.now();

    // "X alanında çalışan hocalar kimler?", "X dersleri hangileri?" ve "X hocanın (Y alanındaki) yayınları neler?":
    // cevabı kod yazar, arama ve model atlanır (gün geçen ders programı soruları hariç)
    const direct = scheduleContext(question)
        ? undefined
        : (areaAnswer(question) ?? courseAnswer(question) ?? publicationAnswer(question));
    if (direct) {
        return {
            answer: direct.answer,
            notFound: false,
            sources: direct.sources.map((s) => ({ ...s, distance: 0 })),
            searchMs: Math.round(performance.now() - start),
            answerMs: 0,
        };
    }

    const queryVector = await embeddings.embedQuery(
        `Instruct: ${QUERY_INSTRUCTION}\nQuery:${question}`,
    );
    const { rows } = await pool.query<Row>(HYBRID_SQL, [JSON.stringify(queryVector), question, FETCH_K]);

    // Gün geçen ders programı sorusunda kod tarafından süzülmüş kesin liste en başa konur
    const exact = scheduleContext(question);
    const exactRow: Row[] = exact
        ? [{ content: exact.content, metadata: { source: exact.source, title: exact.title }, distance: 0, keyword: true, score: 1 }]
        : [];
    // Takvim sorusunda takvim belgeleri de en başa
    const calendar = exact ? [] : await calendarRows(question);

    // Uzun bir belge tüm sonuçları doldurmasın: kaynak başına en fazla MAX_PER_SOURCE parça
    const perSource = new Map<string, number>();
    const searched = rows.filter((row) => {
        const key = String(row.metadata.source);
        // Süzülmüş liste varsa ders programındaki diğer belgeler (gün ve ders belgeleri) modeli karıştırmasın
        if (exact && key.startsWith(exact.source.split("#")[0] ?? exact.source)) return false;
        if (calendar.length > 0 && key.startsWith(CALENDAR_URL)) return false; // zaten en başta
        const count = perSource.get(key) ?? 0;
        if (count >= MAX_PER_SOURCE) return false;
        perSource.set(key, count + 1);
        return true;
    });
    const results = [...exactRow, ...calendar, ...searched].slice(0, TOP_K);

    const afterSearch = performance.now();
    const searchMs = Math.round(afterSearch - start);
    const sources: Source[] = results.map((row) => ({
        source: row.metadata.source,
        title: row.metadata.title,
        page: row.metadata.page,
        distance: row.distance,
    }));

    // Ne anlamca yakın ne de kelime eşleşen bir parça varsa modele hiç sorma
    const relevant = results.some((row) => row.keyword || row.distance <= MAX_DISTANCE);
    if (!relevant) {
        return { answer: NOT_FOUND_ANSWER, notFound: true, sources, searchMs, answerMs: 0 };
    }

    const context = results
        .map((row, i) => {
            const page = row.metadata.page ? `, s. ${row.metadata.page}` : "";
            return `[${i + 1}] (Kaynak: ${row.metadata.source}${page})\n${row.content}`;
        })
        .join("\n\n---\n\n");

    const reply = await chatModel.invoke([
        ["system", SYSTEM_PROMPT],
        ["human", `Bugünün tarihi: ${today()}\n\nKaynaklar:\n\n${context}\n\n---\n\nSoru: ${question}`],
    ]);
    const answerMs = Math.round(performance.now() - afterSearch);
    let answer = cleanAnswer(reply.text);
    const notFound = answer === NOT_FOUND_ANSWER;
    // Bologna'dan gelen kitap listesi kullanıldıysa güncellik notunu ekle
    const usedBookList = results.some((row) => row.content.includes("(güncel olmayabilir)"));
    if (!notFound && BOOK_QUESTION.test(question) && usedBookList) {
        answer = `${answer}\n\n${BOOK_NOTE}`;
    }

    return {
        answer,
        notFound,
        sources,
        searchMs,
        answerMs,
        inputTokens:
            typeof reply.response_metadata?.prompt_eval_count === "number"
                ? reply.response_metadata.prompt_eval_count
                : undefined,
    };
}