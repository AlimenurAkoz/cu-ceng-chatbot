import type { PGVectorStore } from "@langchain/pgvector";
import { chatModel, embeddings } from "./models.js";
import { after } from "node:test";
import { match } from "assert";

const TOP_K = 4;
const MAX_DISTANCE = 0.6;
const NOT_FOUND_ANSWER = "Bu sorunun cevabı bulunamadı. Detay için bölüm sekreterliğine veya danışman hocanıza danışabilirsiniz.";
const QUERY_INSTRUCTION = "Given a university student's question, retrieve relevant passages from official university and department documents that answer the question";
const SYSTEM_PROMPT = `Sen bilgisayar mühendisliği bölümünün öğrenci asistanısın.
Kurallar:
- Sadece "Kaynaklar" bölümündeki bilgileri kullan. Kendi bilgini ekleme, tahmin yürütme.
- Cevap Kaynaklar'da yoksa sadece şunu yaz: "Bu sorunun cevabı bulunamadı. Detay için bölüm sekreterliğine veya danışman hocanıza danışabilirsiniz."
- Kaynaklar sorunun sadece bir kısmını cevaplıyorsa o kısmı cevapla, kalan kısım için belgelerde bilgi olmadığını belirt.
- Kullandığın her bilginin sonuna kaynak numarasını [1], [2] biçiminde yaz.
- Türkçe, kısa ve anlaşılır cevap ver.`;

export interface Source {
    source: string;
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

    const results = await store.similaritySearchVectorWithScore(queryVector, TOP_K);
    const afterSearch = performance.now();
    const searchMs = Math.round(afterSearch - start);
    const bestDistance = results[0]?.[1];
    if(bestDistance === undefined || bestDistance > MAX_DISTANCE){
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
    const afterAnswer = performance.now();

    return {
        answer: reply.text,
        sources: results.map(([doc, distance]) => ({
            source: doc.metadata.source,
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