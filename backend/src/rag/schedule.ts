import { resolve } from "node:path";
import type { ScheduleData, ScheduleSession } from "../crawler/fetchSchedule.js";
import { JsonFile } from "./jsonFile.js";
import { fold } from "./topics.js";

/** npm run crawl bu dosyayı yazar; sunucu ilk ihtiyaçta okur */
export const SCHEDULE_FILE = resolve(import.meta.dirname, "../../../data/crawled/ders-programi.json");

const DAYS = ["Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar"];
/** Türkçe harfler JS'deki \b sınırına uymadığı için kelime sınırı harf olmayan karakterle belirlenir */
const word = (pattern: string) => new RegExp(`(?<!\\p{L})(?:${pattern})(?!\\p{L})`, "u");
const DAY_WORDS: [string, RegExp][] = [
    ["Pazartesi", word("pazartesi\\p{L}*")],
    ["Salı", word("sal[ıi](?:y[ae]|da|nın|ları|lar[ıi])?")],
    ["Çarşamba", word("[çc]ar[şs]amba\\p{L}*")],
    ["Perşembe", word("per[şs]embe\\p{L}*")],
    ["Cuma", word("cuma(?:ya|da|nın|ları|lar[ıi])?")],
    ["Cumartesi", word("cumartesi\\p{L}*")],
];
const YEAR_WORDS: Record<string, number> = { birinci: 1, ikinci: 2, "üçüncü": 3, "dördüncü": 4 };

export interface ScheduleQuery {
    day: string;
    minute: number | undefined; // gün içindeki dakika (10:00 → 600)
    time: string | undefined;   // "10:00"
    year: number | undefined;
    shift: "I" | "II" | undefined;
}

export interface ExactContext {
    source: string;
    title: string;
    content: string;
}

const scheduleFile = new JsonFile<ScheduleData>(SCHEDULE_FILE);
export const loadSchedule = () => scheduleFile.get();

const toMinute = (hhmm: string) => {
    const [h = "0", m = "0"] = hhmm.split(":");
    return Number(h) * 60 + Number(m);
};
const pad = (n: number) => String(n).padStart(2, "0");

/** "bugün" / "yarın" → Türkiye saatine göre gün adı */
function relativeDay(offset: number): string {
    const now = new Date(Date.now() + offset * 86_400_000);
    const name = new Intl.DateTimeFormat("tr-TR", { weekday: "long", timeZone: "Europe/Istanbul" }).format(now);
    return DAYS.find((d) => d.toLocaleLowerCase("tr") === name.toLocaleLowerCase("tr")) ?? name;
}

/** Soruda gün geçiyorsa gün, saat, sınıf ve öğretim türünü düzenli ifadelerle çıkarır; geçmiyorsa undefined. */
export function parseScheduleQuery(question: string): ScheduleQuery | undefined {
    const q = question.toLocaleLowerCase("tr");
    let day = DAY_WORDS.find(([, re]) => re.test(q))?.[0];
    if (!day && word("bug[üu]n\\p{L}*").test(q)) day = relativeDay(0);
    if (!day && word("yar[ıi]n\\p{L}*").test(q)) day = relativeDay(1);
    if (!day) return undefined;

    // Saat: "10:00", "10.30", "saat 10"
    const hm = /(?:^|\D)(\d{1,2})[:.](\d{2})(?!\d)/.exec(q) ?? /saat\s*(\d{1,2})(?!\d|[:.]\d)/.exec(q);
    const hour = hm ? Number(hm[1]) : NaN;
    const min = hm?.[2] ? Number(hm[2]) : 0;
    const minute = hour >= 0 && hour < 24 && min < 60 ? hour * 60 + min : undefined;

    const yearDigit = /([1-4])\s*\.?\s*s[ıi]n[ıi]f/.exec(q)?.[1];
    const yearWord = Object.entries(YEAR_WORDS).find(([w]) => new RegExp(`${w}\\s*s[ıi]n[ıi]f`).test(q))?.[1];
    const year = yearDigit ? Number(yearDigit) : yearWord;

    // Romen rakamı büyük harfle yazılır; Türkçe küçültme "I"yı "ı" yaptığı için orijinal metne bakılır
    const shift = /(^|[^A-Za-zİı])II\.?\s*[öÖ]ğretim|ikinci\s+öğretim|gece\s+öğretim/i.test(question) ? "II"
        : /(^|[^A-Za-zİı])I\.?\s*[öÖ]ğretim|birinci\s+öğretim|normal\s+öğretim|gündüz/i.test(question) ? "I"
        : undefined;

    return {
        day,
        minute,
        time: minute === undefined ? undefined : `${pad(Math.floor(minute / 60))}:${pad(minute % 60)}`,
        year,
        shift,
    };
}

/** Kriterlere uyan dersleri listeler. Aralık hesabını model değil kod yapar. */
export function filterSessions(sessions: ScheduleSession[], q: ScheduleQuery): ScheduleSession[] {
    return sessions
        .filter((s) => s.day === q.day)
        .filter((s) => q.minute === undefined || (toMinute(s.start) <= q.minute && q.minute < toMinute(s.end)))
        .filter((s) => q.year === undefined || s.year === q.year)
        .filter((s) => q.shift === undefined || s.shift === q.shift)
        .toSorted((a, b) => a.start.localeCompare(b.start) || (a.year ?? 9) - (b.year ?? 9));
}

const PLACE_INTENT = /nerede|nerde|hangi (derslik|sinif|salon|kat|bina|lab)|derslig/;

/** "Veri Yapıları dersi nerede?" gibi gün geçmeyen yer sorularında dersin bütün saatlerini ve dersliklerini verir */
function courseContext(question: string, data: ScheduleData): ExactContext | undefined {
    const q = fold(question);
    if (!PLACE_INTENT.test(q)) return undefined;
    const code = q.match(/(?<![a-z])([a-z]{2,4})\s?(\d{3,4}s?)(?![a-z0-9])/);
    const wanted = code ? `${code[1]}${code[2]}` : undefined;
    const matches = data.sessions.filter((s) => {
        const [first = "", ...rest] = s.course.split(" ");
        const name = fold(rest.join(" "));
        return wanted ? fold(first) === wanted : name.length >= 5 && q.includes(name);
    });
    if (matches.length === 0) return undefined;

    const course = matches[0]?.course ?? "";
    const title = `${course} dersinin saatleri ve derslikleri - ${data.semester} yarıyılı ders programı`;
    const lines = matches
        .toSorted((a, b) => DAYS.indexOf(a.day) - DAYS.indexOf(b.day) || a.start.localeCompare(b.start))
        .map((s) => `- ${s.day} ${s.start}-${s.end} (${s.year ?? "?"}. sınıf, ${s.shift ?? "?"}. öğretim) · ${s.who} · derslik: ${s.room}`);
    const content = [`# ${title}`, `${course} dersi ders programına göre şu saatlerde ve dersliklerde yapılır:\n${lines.join("\n")}`].join("\n\n");
    return { source: `${data.pdfUrl}#ders-${encodeURIComponent(fold(course).replace(/[^a-z0-9]+/g, "-"))}`, title, content };
}

/** Gün içeren ders programı sorusu için kesin, süzülmüş bir bağlam üretir. Uygun değilse undefined. */
export function scheduleContext(question: string): ExactContext | undefined {
    const data = loadSchedule();
    if (!data) return undefined;
    const q = parseScheduleQuery(question);
    if (!q) return courseContext(question, data);

    const matches = filterSessions(data.sessions, q);
    const parts = [
        q.year ? `${q.year}. sınıfın` : "",
        q.shift ? `${q.shift}. öğretim` : "",
        `${q.day} günü`,
        q.time ? `saat ${q.time}'da devam eden (o saati kapsayan)` : "",
        "dersleri",
    ].filter(Boolean);
    const title = `${parts.join(" ")} - ${data.semester} yarıyılı ders programı`;
    const lines = matches.map(
        (s) => `- ${s.start}-${s.end} · ${s.course} (${s.year ?? "?"}. sınıf, ${s.shift ?? "?"}. öğretim) · ${s.who} · derslik: ${s.room}`,
    );
    const content = [
        `# ${title}`,
        matches.length > 0
            ? `Bu koşullara uyan derslerin tam listesi (${matches.length} ders):\n${lines.join("\n")}`
            : "Ders programına göre bu koşullara uyan ders yoktur.",
    ].join("\n\n");

    const daySlug = q.day.toLocaleLowerCase("tr").replace(/[^\p{L}\p{N}]+/gu, "-");
    return { source: `${data.pdfUrl}#gun-${encodeURIComponent(daySlug)}`, title, content };
}

/** Testler için önbelleği değiştirmeye izin verir */
export function setScheduleForTest(data: ScheduleData | null): void {
    scheduleFile.setForTest(data);
}