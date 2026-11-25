import { chatModel, embeddings } from "../rag/models.js";
import { getVectorStore } from "../rag/vectorStore.js";

const TOP_K = 5;
const QUERY_INSTRUCTION = "Given a university student's question, retrieve relevant passages from official university and department documents that answer the question";
const SYSTEM_PROMPT = `Sen bilgisayar mühendisliği bölümünün öğrenci asistanısın.
Kurallar:
- Sadece "Kaynaklar" bölümündeki bilgileri kullan. Kendi bilgini ekleme, tahmin yürütme.
- Cevap Kaynaklar'da yoksa sadece şunu yaz: "Bu sorunun cevabı bulunamadı. Detay için bölüm sekreterliğine veya danışman hocanıza danışabilirsiniz."
- Kaynaklar sorunun sadece bir kısmını cevaplıyorsa o kısmı cevapla, kalan kısım için belgelerde bilgi olmadığını belirt.
- Kullandığın her bilginin sonuna kaynak numarasını [1], [2] biçiminde yaz.
- Türkçe, kısa ve anlaşılır cevap ver.`;

const question = process.argv.slice(2).join(" ").trim();
if (!question) {
    console.error("Kullanım: npm run ask -- 'sorunuz'");
    process.exit(1);
}

const store = await getVectorStore();
try {
    const start = performance.now();
    const queryText = `Instruct: ${QUERY_INSTRUCTION}\nQuery:${question}`;

    const queryVector = await embeddings.embedQuery(queryText);

    const results = await store.similaritySearchVectorWithScore(queryVector, TOP_K);
    const afterSearch = performance.now();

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
    const afterAnswer = performance.now();

    console.log(`\n${question}\n`);
    console.log(`${reply.content}\n`);

    console.log("Kaynaklar:");
    results.forEach(([doc, distance], i) => {
        const page = doc.metadata.page ? `, s. ${doc.metadata.page}` : "";
        console.log(`[${i + 1}] ${doc.metadata.source}${page}  (mesafe: ${distance.toFixed(3)})`);
    });

    const searchMs = (afterSearch - start).toFixed(0);
    const answerMs = (afterAnswer - afterSearch).toFixed(0);
    const inputTokens = reply.response_metadata?.prompt_eval_count ?? "?";
    console.log(`\n⏱  Arama: ${searchMs} ms | Cevap: ${answerMs} ms | Girdi token: ${inputTokens}`);
} finally {
    await store.end();
}