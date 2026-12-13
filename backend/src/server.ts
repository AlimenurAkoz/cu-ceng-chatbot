import express from "express";
import cors from "cors";
import { config } from "./config.js";
import { answerQuestion } from "./rag/answer.js";
import { getVectorStore } from "./rag/vectorStore.js";
import type { Request, Response, NextFunction } from "express";
import { parseHistory } from "./rag/history.js";
import { rewriteQuestion } from "./rag/rewrite.js";
import { chatModel, embeddings } from "./rag/models.js";

const MAX_QUESTION_LENGTH = 500;
const store = await getVectorStore();
const app = express();
app.use(cors({ origin: config.corsOrigin }));
app.use(express.json({ limit: "32kb" }));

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

    const parsed = parseHistory(req.body?.history);
    if (!parsed.ok) {
        res.status(400).json({ error: parsed.error });
        return;
    }
    
    let searchQuestion = cleanQuestion;
    let rewriteMs: number | undefined;
    if (parsed.turns.length > 0) {
        const rewritten = await rewriteQuestion(parsed.turns, cleanQuestion);
        searchQuestion = rewritten.question;
        rewriteMs = rewritten.rewriteMs;
        console.log(`[rewrite] "${cleanQuestion}" → "${searchQuestion}" (${rewriteMs} ms)`);
    }

    const result = await answerQuestion(store, searchQuestion);
    res.json({
        ...result,
        rewrittenQuestion: searchQuestion !== cleanQuestion ? searchQuestion : undefined,
        rewriteMs,
    });
});

// Hata yakalayıcı
app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    console.error(err);
    const status =
        typeof err === "object" && err !== null && "status" in err &&
        typeof err.status === "number" && err.status >= 400 && err.status < 500
            ? err.status
            : 500;
    const message = status === 500
        ? "Şu anda cevap üretilemiyor, lütfen daha sonra tekrar deneyin."
        : "Geçersiz istek.";
    res.status(status).json({ error: message });
});

const server = app.listen(config.port, () => {
    console.log(`Sunucu çalışıyor: http://localhost:${config.port}`);
});

//Açılışta ısınma
async function warmUp(): Promise<void> {
    const start = performance.now();
    try {
        await embeddings.embedQuery("ısınma");
        await chatModel.invoke("Merhaba");
        console.log(`Modeller hazır (${Math.round(performance.now() - start)} ms)`);
    } catch (err) {
        console.error("Isınma başarısız (sunucu yine de çalışıyor):", err);
    }
}
void warmUp();

function shutdown(signal: NodeJS.Signals){
    console.log(`\n${signal} alındı, sunucu kapatılıyor...`);
    server.close(() => {
        store.end().finally(() => process.exit(0));
    });
    setTimeout(() => process.exit(1), 5000).unref();
}

process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);
