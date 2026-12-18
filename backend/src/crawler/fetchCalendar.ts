import { load } from "cheerio";
import type { CrawledDoc } from "./fetchSite.js";
import { USER_AGENT } from "./sources.js";

/** Üniversitenin akademik takvim sayfası (robots.txt yok; içerik sunucuda HTML olarak geliyor) */
export const CALENDAR_URL = "https://www.cumhuriyet.edu.tr/akademik-takvim";

/** Sayfadaki birimlerden (39 birim) bizi ilgilendirenler ve belge başlığına eklenecek açıklama */
const UNITS: [unit: string, note: string][] = [
    ["Mühendislik Fakültesi", "Bilgisayar Mühendisliği bölümü bu fakültededir"],
    [
        "Yabancı Diller Yüksekokulu",
        "yalnızca hazırlık sınıfı öğrencileri ve İngilizce muafiyet sınavı için; bölüm dersleri için Mühendislik Fakültesi takvimi geçerlidir",
    ],
];

/** Tarihin anlamı açık olmayan satırlar için açıklama */
const LABEL_NOTES: Record<string, string> = {
    "Derslere Başlama": "Derslerin başlangıcı ve bitişi (ders dönemi)",
};

const MONTHS = ["Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"];
const clean = (s: string) => s.replace(/\s+/g, " ").trim();
const slug = (s: string) => s.toLocaleLowerCase("tr").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "");

/** "07/09/2026 00:00:00" → "7 Eylül 2026" */
function trDate(raw: string): string {
    const m = /(\d{2})\/(\d{2})\/(\d{4})/.exec(raw);
    if (!m) return clean(raw);
    return `${Number(m[1])} ${MONTHS[Number(m[2]) - 1] ?? m[2]} ${m[3]}`;
}

/** "07/09/2026 00:00:00 - 11/09/2026 23:59:59" → "7 Eylül 2026 - 11 Eylül 2026" (tek günse tek tarih) */
function trRange(raw: string): string {
    const [from = "", to = ""] = raw.split(/\s+-\s+/);
    const a = trDate(from);
    const b = to ? trDate(to) : "";
    return !b || a === b ? a : `${a} - ${b}`;
}

/** Sayfa HTML'inden ilgili birimlerin dönem bazlı takvim belgelerini üretir */
export function parseCalendar(html: string): CrawledDoc[] {
    const $ = load(html);
    const year = clean($("body").text()).match(/\d{4}\s*-\s*\d{4} Öğretim Yılı/)?.[0]?.replace(/\s*-\s*/, "-");
    const docs: CrawledDoc[] = [];

    for (const [unit, note] of UNITS) {
        const block = $("details.akt-birim").filter((_, el) => clean($(el).attr("data-ad") ?? "") === unit).first();
        if (block.length === 0) continue;

        let term = "";
        const terms = new Map<string, string[]>();
        block.find(".akt-icerik").children().each((_, el) => {
            const row = $(el);
            if (row.hasClass("akt-donem")) {
                term = clean(row.text());
                terms.set(term, []);
            } else if (row.hasClass("akt-satir") && term) {
                const label = clean(row.find(".akt-aciklama").text());
                const dates = trRange(clean(row.find(".akt-tarih").text()));
                if (label) terms.get(term)?.push(`- ${LABEL_NOTES[label] ?? label}: ${dates}`);
            }
        });

        for (const [termName, lines] of terms) {
            if (lines.length === 0) continue;
            const title = `Akademik Takvim - ${unit} - ${termName}`;
            docs.push({
                source: `takvim:${slug(unit)}-${slug(termName)}`,
                title,
                url: `${CALENDAR_URL}#${encodeURIComponent(`${slug(unit)}-${slug(termName)}`)}`,
                text: [
                    `# ${title}`,
                    `Sivas Cumhuriyet Üniversitesi ${year ?? "akademik"} takvimi, ${unit} (${note}). ${termName} için tarihler:`,
                    lines.join("\n"),
                ].join("\n\n"),
                files: [],
            });
        }
    }
    return docs;
}

export async function crawlCalendar(): Promise<CrawledDoc[]> {
    const res = await fetch(CALENDAR_URL, { headers: { "User-Agent": USER_AGENT } });
    if (!res.ok) throw new Error(`${CALENDAR_URL}: HTTP ${res.status}`);
    const docs = parseCalendar(await res.text());
    // Sayfa yapısı değişirse eski takvim silinmesin diye hata ver
    if (docs.length === 0) throw new Error(`${CALENDAR_URL}: takvim satırı bulunamadı (sayfa yapısı değişmiş olabilir)`);
    return docs;
}