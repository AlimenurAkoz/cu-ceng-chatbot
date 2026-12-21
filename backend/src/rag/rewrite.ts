import { chatModel } from "./models.js";
import type { ChatTurn } from "./history.js";

const SYSTEM_PROMPT = `Sana bir sohbet geçmişi ve öğrencinin son sorusu verilecek.
Görevin: son soruyu, geçmişi okumadan da anlaşılacak tek ve bağımsız bir soruya dönüştürmek.
Kurallar:
1. Soruyu CEVAPLAMA, sadece yeniden yaz.
2. Son soruda konu eksikse ("peki", "bu", "onun", "kaynak kitabı ne" gibi), geçmişte konuşulan EN SON dersi veya konuyu soruya açıkça ekle.
3. Son soru zaten bağımsızsa aynen yaz.
4. Sadece soruyu yaz; açıklama, tırnak veya ön ek ekleme.
5. Türkçe yaz.
Örnek:
Sohbet geçmişi:
Öğrenci: Erasmus başvurusu ne zaman yapılır?
Asistan: Başvurular her yıl şubat ayında yapılır.
Son soru: Peki şartları neler?
Bağımsız soru: Erasmus başvurusunun şartları neler?`;

/** Takip sorularında geçen, konu taşımayan kelimeler (yeniden yazılan soruda olmaları gerekmez) */
const FILLER = /^(peki|simdi|acaba|onun|bunun|sunun|onlar|bunlar|neler|nedir|nasil|hangi|hangisi|nerede|kadar|mudur|midir|olan|icin)$/;

/** "Yapay Zekâ" → "yapay zeka", "Arslan'ın" → "arslan'in" */
const fold = (s: string) =>
    s.toLocaleLowerCase("tr").normalize("NFD").replace(/\p{M}/gu, "").replace(/ı/g, "i");

/**
 * Model bazen bağımsız bir soruyu geçmişin konusuna çekip anlamını değiştiriyor
 * ("Halil Arslan'ın odası nerede?" → "Halil Arslan'ın çalışma alanları neler?").
 * Asıl sorudaki anlamlı kelimelerin hepsi (ekleri değişebileceği için ilk 4 harfi) yeni soruda geçmiyorsa
 * yeniden yazma reddedilir.
 */
export function keepsMeaning(original: string, rewritten: string): boolean {
    const target = fold(rewritten);
    return fold(original)
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length >= 4 && !FILLER.test(w))
        .every((w) => target.includes(w.slice(0, 4)));
}

function formatHistory(turns: ChatTurn[]): string {
    return turns
        .map((t) => `${t.role === "user" ? "Öğrenci" : "Asistan"}: ${t.content}`)
        .join("\n");
}

function cleanOutput(text: string): string {
    const firstLine = text.trim().split("\n")[0] ?? "";
    return firstLine
        .replace(/^bağımsız soru\s*:\s*/i, "")
        .replace(/^["'“”]+|["'“”]+$/g, "")
        .trim();
}

export async function rewriteQuestion(
    history: ChatTurn[],
    question: string,
): Promise<{ question: string; rewriteMs: number }> {
    const start = performance.now();
    const response = await chatModel.invoke([
        ["system", SYSTEM_PROMPT],
        ["human", `Sohbet geçmişi:\n${formatHistory(history)}\n\nSon soru: ${question}\n\nBağımsız soru:`],
    ]);
    const raw = typeof response.content === "string" ? response.content : "";
    const rewritten = cleanOutput(raw);
    const rewriteMs = Math.round(performance.now() - start);

    if (rewritten.length === 0 || rewritten.length > 500) return { question, rewriteMs };
    if (!keepsMeaning(question, rewritten)) {
        console.log(`[rewrite] reddedildi, asıl soru kullanılıyor: "${rewritten}"`);
        return { question, rewriteMs };
    }
    return { question: rewritten, rewriteMs };
}