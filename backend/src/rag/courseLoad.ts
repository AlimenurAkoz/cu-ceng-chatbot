import type { AreaAnswer } from "./areas.js";

const REGULATION = "https://www.resmigazete.gov.tr/eskiler/2026/02/20260201-4.htm";
const NAME = "Eğitim-Öğretim ve Sınav Yönetmeliği";

const LIMIT_WORDS = /en fazla|en çok|maksimum|azami|üst sınır|sınırı/;
const LOAD_WORDS = /(?<!\p{L})(ders|akts|kredi)/u;
const TAKE = /(?<!\p{L})al[ıi]?(n|abil|ır|ir|mak|ma)/u;

// "En fazla kaç ders/AKTS alabilirim?" sorusunu kod cevaplar: model Madde 25'teki alt sınırı üst sınır sanıyordu
export function courseLoadAnswer(question: string): AreaAnswer | undefined {
    const q = question.toLocaleLowerCase("tr");
    const asksLimit = (LIMIT_WORDS.test(q) && LOAD_WORDS.test(q) && TAKE.test(q)) || q.includes("ders yükü");
    if (!asksLimit || /devams|mezun/.test(q)) return undefined;

    return {
        answer: [
            "Yönetmeliğe göre bir öğrenci haftada en fazla 36 saat ders alabilir (ortak zorunlu dersler hariç; bitirme ödevi ve enformatik dersleri de bu sınırın dışındadır). Mezuniyetine tek dersi kalan öğrenci, yönetim kurulu kararıyla bu sınıra ek olarak bir ders daha alabilir [1].",
            "Yönetmelikte AKTS cinsinden bir üst sınır yoktur. Madde 25'teki 30 AKTS, müfredatta bir yarıyıla konan ders yükünün alt sınırıdır; öğrencinin alabileceği en fazla ders yükü değildir [2].",
            "Üst yarıyıldan ders almak için önceki yarıyıllardan başarısız dersinin olmaması ve ağırlıklı genel not ortalamasının 3,00'ın üstünde olması, ayrıca danışmanın olumlu görüşü ve yönetim kurulu onayı gerekir; toplam yine en fazla 36 saattir [3].",
        ].join("\n\n"),
        sources: [
            { source: `${REGULATION}#madde-26`, title: `${NAME} - Madde 26: Ders alma ve bırakma` },
            { source: `${REGULATION}#madde-25`, title: `${NAME} - Madde 25: Ders yükü` },
            { source: `${REGULATION}#madde-28`, title: `${NAME} - Madde 28: Üst yarıyıldan ders alma` },
        ],
    };
}