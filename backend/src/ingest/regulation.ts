import { readFile } from "node:fs/promises";
import { PDFParse } from "pdf-parse";
import type { CrawledDoc } from "../crawler/fetchSite.js";

/** Yönetmeliğin Resmî Gazete'deki aslı (kaynak bağlantısı olarak gösterilir) */
export const REGULATION_URL = "https://www.resmigazete.gov.tr/eskiler/2026/02/20260201-4.htm";
const REGULATION_NAME = "Eğitim-Öğretim ve Sınav Yönetmeliği";

/** Tarayıcıdan PDF'e basılırken her sayfaya eklenen üst/alt bilgi satırları */
const PAGE_NOISE = [
    /^\d{1,2}\.\d{2}\.\d{4} \d{2}:\d{2}\s/,         // "3.02.2026 08:39  1 Şubat 2026 PAZAR"
    /^https:\/\/www\.resmigazete\.gov\.tr\/\S+\s+\d+\/\d+$/, // "https://...htm  3/16"
];
const PART = /^[A-ZÇĞİÖŞÜ]+ BÖLÜM$/;      // "BİRİNCİ BÖLÜM" (sonraki satır bölüm adıdır)
const ARTICLE = /^MADDE (\d+)-/;

interface Article { no: string; heading: string; lines: string[]; }

/** Önceki satır kısa ve noktalama ile bitmiyorsa madde başlığıdır ("Devam zorunluluğu ve ders tekrarı") */
const isHeading = (line: string | undefined) =>
    line !== undefined && line.length > 0 && line.length < 80 && !/[.,;:)]$/.test(line);

export function splitRegulation(text: string): CrawledDoc[] {
    const lines: string[] = [];
    let skipNext = false;
    for (const raw of text.split("\n")) {
        const line = raw.trim();
        if (skipNext) { skipNext = false; continue; }
        if (!line || PAGE_NOISE.some((re) => re.test(line))) continue;
        if (PART.test(line)) { skipNext = true; continue; }
        lines.push(line);
    }

    const articles: Article[] = [];
    const preface: string[] = []; // ilk maddeden önceki satırlar (yönetmeliğin adı vb.)
    for (const line of lines) {
        const m = ARTICLE.exec(line);
        const current = articles.at(-1)?.lines ?? preface;
        if (m) {
            // Başlık satırı bir önceki maddenin sonuna eklenmişti: oradan alıp yeni maddeye taşı
            const heading = isHeading(current.at(-1)) ? (current.pop() ?? "") : "";
            articles.push({ no: m[1] ?? "", heading, lines: [line] });
        } else {
            current.push(line);
        }
    }

    return articles.map((a) => {
        const title = `${REGULATION_NAME} - Madde ${a.no}${a.heading ? `: ${a.heading}` : ""}`;
        return {
            source: `yonetmelik:madde-${a.no}`,
            title,
            url: `${REGULATION_URL}#madde-${a.no}`,
            text: `# ${title}\n\n${a.lines.join("\n")}`,
            files: [],
        };
    });
}

export async function loadRegulation(filePath: string): Promise<CrawledDoc[]> {
    const parser = new PDFParse({ data: new Uint8Array(await readFile(filePath)) });
    try {
        const result = await parser.getText();
        const docs = splitRegulation(result.pages.map((p) => p.text).join("\n"));
        if (docs.length === 0) throw new Error(`${filePath}: hiç madde bulunamadı`);
        return docs;
    } finally {
        await parser.destroy();
    }
}