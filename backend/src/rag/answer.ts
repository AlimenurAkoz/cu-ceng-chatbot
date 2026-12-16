import type { PGVectorStore } from "@langchain/pgvector";
import { chatModel, embeddings } from "./models.js";

const TOP_K = 4;
const FETCH_K = 12;          // önce bu kadar aday çekilir
const MAX_PER_SOURCE = 2;    // aynı belgeden en fazla bu kadar parça
const MAX_DISTANCE = 0.6;
const NOT_FOUND_ANSWER = "Bu sorunun cevabı bulunamadı. Detay için bölüm sekreterliğine veya danışman hocanıza danışabilirsiniz.";
const QUERY_INSTRUCTION = "Given a university student's question, retrieve relevant passages from official university and department documents that answer the question";
const SYSTEM_PROMPT = `Sen bilgisayar mühendisliği bölümünün öğrenci asistanısın.
Kurallar:
- Sadece "Kaynaklar" bölümündeki bilgileri kullan. Kendi bilgini ekleme, tahmin yürütme.
- Cevap Kaynaklar'da yoksa sadece şunu yaz: "Bu sorunun cevabı bulunamadı. Detay için bölüm sekreterliğine veya danışman hocanıza danışabilirsiniz."
- Kaynaklar sorunun sadece bir kısmını cevaplıyorsa o kısmı cevapla, kalan kısım için belgelerde bilgi olmadığını belirt.
- Kullandığın her bilginin sonuna kaynak numarasını [1], [2] biçiminde yaz.
- Kaynaktaki bir kural sadece belirli bölümler veya koşullar için geçerliyse ve bu bölümün o koşulu taşıdığı açıkça yazmıyorsa, cevaba "Evet" veya "Hayır" ile başlama. Örneğin kaynak "X olan bölümlerde Y zorunludur" diyorsa ve bu bölümde X olup olmadığı yazmıyorsa şöyle yaz: "Kaynaklara göre X olan bölümlerde Y zorunludur; bu bölümde X olup olmadığı belgelerde yer almıyor."
- Kaynak kitap veya ders notu sorulursa "Bilgi paketindeki kaynaklar" ve "Bilgi paketindeki ders notları" listelerini aynen ver ve cevabın sonuna şu cümleyi ekle: "Bu liste Bologna bilgi paketinden alınmıştır ve güncel olmayabilir; güncel kaynaklar için dersin öğretim elemanına danışın." Bu durumda "cevabı bulunamadı" yazma.
- Türkçe, kısa ve anlaşılır cevap ver.Düz metin yaz; *, ** veya # gibi biçimlendirme işaretleri kullanma (madde için "- " kullanabilirsin).`;

export interface Source {
    source: string;
    title?: string | undefined;
    page?: number | undefined;
    distance: number;
}
export interface AnswerResult {
    answer: string;
    sources: Source[];
    searchMs: number;
    answerMs: number;
    inputTokens?: number | undefined;
}

export async function answerQuestion(store: PGVectorStore, question: string): Promise<AnswerResult> {
    const start = performance.now();

    const queryVector = await embeddings.embedQuery(
        `Instruct: ${QUERY_INSTRUCTION}\nQuery:${question}`,
    );

    const candidates = await store.similaritySearchVectorWithScore(queryVector, FETCH_K);
    // Uzun bir belge tüm sonuçları doldurmasın: kaynak başına en fazla MAX_PER_SOURCE parça
    const perSource = new Map<string, number>();
    const results = candidates
        .filter(([doc]) => {
            const key = String(doc.metadata.source);
            const count = perSource.get(key) ?? 0;
            if (count >= MAX_PER_SOURCE) return false;
            perSource.set(key, count + 1);
            return true;
        })
        .slice(0, TOP_K);

    const afterSearch = performance.now();
    const searchMs = Math.round(afterSearch - start);
    const bestDistance = results[0]?.[1];
    if (bestDistance === undefined || bestDistance > MAX_DISTANCE) {
        return { answer: NOT_FOUND_ANSWER, sources: [], searchMs, answerMs: 0 };
    }

    const context = results
        .map(([doc], i) => {
            const page = doc.metadata.page ? `, s. ${doc.metadata.page}` : "";
            return `[${i + 1}] (Kaynak: ${doc.metadata.source}${page})\n${doc.pageContent}`;
        })
        .join("\n\n---\n\n");

    const reply = await chatModel.invoke([
        ["system", SYSTEM_PROMPT],
        ["human", `Kaynaklar:\n\n${context}\n\n---\n\nSoru: ${question}`],
    ]);
    const answerMs = Math.round(performance.now() - afterSearch);
    const answer = reply.text.trim();
    // Model "bulunamadı" dediyse kaynak listesi gösterilmesin
    const notFound = answer === NOT_FOUND_ANSWER;

    return {
        answer,
        sources: notFound
            ? []
            : results.map(([doc, distance]) => ({
                source: doc.metadata.source,
                title: doc.metadata.title,
                page: doc.metadata.page,
                distance,
            })),
        searchMs,
        answerMs,
        inputTokens:
            typeof reply.response_metadata?.prompt_eval_count === "number"
                ? reply.response_metadata.prompt_eval_count
                : undefined,
    };
}