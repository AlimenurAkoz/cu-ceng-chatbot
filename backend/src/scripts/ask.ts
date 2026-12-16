import { pool } from "../db/pool.js";
import { answerQuestion } from "../rag/answer.js";

const question = process.argv.slice(2).join(" ").trim();
if (!question) {
    console.error("Kullanım: npm run ask -- 'sorunuz'");
    process.exit(1);
}

try {
    const result = await answerQuestion(question);

    console.log(`\n${question}\n`);
    console.log(`${result.answer}\n`);

    // Teşhis için kaynaklar "bulunamadı" durumunda da yazdırılır
    console.log(result.notFound ? "Kaynaklar (cevapta kullanılmadı):" : "Kaynaklar:");
    result.sources.forEach((s, i) => {
        const page = s.page ? `, s. ${s.page}` : "";
        console.log(`[${i + 1}] ${s.source}${page}  (mesafe: ${s.distance.toFixed(3)})`);
    });

    console.log(
        `\n Arama: ${result.searchMs} ms | Cevap: ${result.answerMs} ms | Girdi token: ${result.inputTokens ?? "?"}`,
    );
} finally {
    await pool.end();
}