import { pool } from "../db/pool.js";
import { chatModel, embeddings } from "./models.js";
import { CHUNKS_TABLE } from "./vectorStore.js";

const TOP_K = 4;
const FETCH_K = 12;          // her iki aramadan da bu kadar aday çekilir
const MAX_PER_SOURCE = 2;    // aynı belgeden en fazla bu kadar parça
const RRF_K = 60;            // Reciprocal Rank Fusion sabiti (yaygın varsayılan)
const MAX_DISTANCE = 0.6;
const NOT_FOUND_ANSWER = "Bu sorunun cevabı bulunamadı. Detay için bölüm sekreterliğine veya danışman hocanıza danışabilirsiniz.";
const QUERY_INSTRUCTION = "Given a university student's question, retrieve relevant passages from official university and department documents that answer the question";
const SYSTEM_PROMPT = `Sen bilgisayar mühendisliği bölümünün öğrenci asistanısın.
Kurallar:
- Sadece "Kaynaklar" bölümündeki bilgileri kullan. Kendi bilgini ekleme, tahmin yürütme.
- Cevap Kaynaklar'da hiç yoksa sadece şunu yaz: "Bu sorunun cevabı bulunamadı. Detay için bölüm sekreterliğine veya danışman hocanıza danışabilirsiniz." Sorunun bir kısmını cevapladıysan bu cümleyi ekleme.
- Kaynaklar sorunun sadece bir kısmını cevaplıyorsa o kısmı cevapla, kalan kısım için belgelerde bilgi olmadığını belirt.
- Kullandığın her bilginin sonuna kaynak numarasını [1], [2] biçiminde yaz.
- Kaynaktaki bir kural sadece belirli bölümler veya koşullar için geçerliyse ve bu bölümün o koşulu taşıdığı açıkça yazmıyorsa, cevaba "Evet" veya "Hayır" ile başlama. Örneğin kaynak "X olan bölümlerde Y zorunludur" diyorsa ve bu bölümde X olup olmadığı yazmıyorsa şöyle yaz: "Kaynaklara göre X olan bölümlerde Y zorunludur; bu bölümde X olup olmadığı belgelerde yer almıyor."
- Sadece soru bir dersin kaynak kitabı veya ders notu hakkındaysa: "Bilgi paketindeki kaynaklar" ve "Bilgi paketindeki ders notları" listelerini aynen ver ve cevabın sonuna şu cümleyi ekle: "Bu liste Bologna bilgi paketinden alınmıştır ve güncel olmayabilir; güncel kaynaklar için dersin öğretim elemanına danışın." Başka sorularda bu cümleyi yazma.
- Türkçe, kısa ve anlaşılır cevap ver. Düz metin yaz; *, ** veya # gibi biçimlendirme işaretleri kullanma (madde için "- " kullanabilirsin).`;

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

    const queryVector = await embeddings.embedQuery(
        `Instruct: ${QUERY_INSTRUCTION}\nQuery:${question}`,
    );
    const { rows } = await pool.query<Row>(HYBRID_SQL, [JSON.stringify(queryVector), question, FETCH_K]);

    // Uzun bir belge tüm sonuçları doldurmasın: kaynak başına en fazla MAX_PER_SOURCE parça
    const perSource = new Map<string, number>();
    const results = rows
        .filter((row) => {
            const key = String(row.metadata.source);
            const count = perSource.get(key) ?? 0;
            if (count >= MAX_PER_SOURCE) return false;
            perSource.set(key, count + 1);
            return true;
        })
        .slice(0, TOP_K);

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
        ["human", `Kaynaklar:\n\n${context}\n\n---\n\nSoru: ${question}`],
    ]);
    const answerMs = Math.round(performance.now() - afterSearch);
    const answer = reply.text.trim();

    return {
        answer,
        notFound: answer === NOT_FOUND_ANSWER,
        sources,
        searchMs,
        answerMs,
        inputTokens:
            typeof reply.response_metadata?.prompt_eval_count === "number"
                ? reply.response_metadata.prompt_eval_count
                : undefined,
    };
}