import { PDFParse } from "pdf-parse";
import type { CrawledDoc } from "./fetchSite.js";
import { describeRoom } from "./locations.js";
import { USER_AGENT } from "./sources.js";

const DAYS = ["Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi"];
const TITLES = "Prof\\. Dr\\.|Doç\\. Dr\\.|Dr\\. Öğr\\. Üyesi|Öğr\\. Gör\\.|Arş\\. Gör\\.";
/** Kod (yoksa boş) + ders adı + [öğretim elemanı | Uzaktan Eğitim | Çevrimiçi] + gün + saat + derslik */
const ROW = new RegExp(
    `^(?:([A-ZÇĞİÖŞÜ]+\\d+[A-Z]?)\\s+)?(.+?)\\s+(?:((?:${TITLES})\\s.+?)|(Uzaktan Eğitim|Çevrimiçi))?\\s*(${DAYS.join("|")})\\s+(\\d{2}:\\d{2}-\\d{2}:\\d{2})\\s+(.+)$`,
    "u",
);
/** Her tablonun başlık satırı; PDF'te sınıf/öğretim başlıkları metinden ayrı (karışık sırada) geldiği için tablolar bununla ayrılır */
const TABLE_HEADER = /^Kod\s+Ders Adı\s+Ders Sorumlusu/u;
const SEMESTER = /(\d{4}-\d{4}) ÖĞRETİM YILI (GÜZ|BAHAR|YAZ) YARIYILI/u;
const SEASON: Record<string, string> = { GÜZ: "Güz", BAHAR: "Bahar", YAZ: "Yaz" };

interface Session {
    rawName: string;
    instructor: string | undefined;
    mode: string | undefined;
    day: string;
    time: string;
    room: string;
    group: string; // "1. sınıf, I. öğretim"
}
interface Course { code: string | undefined; name: string; sessions: Session[]; }

/** Kodla süzmek için yapılandırılmış ders programı (data/crawled/ders-programi.json) */
export interface ScheduleSession {
    day: string;
    start: string;   // "09:10"
    end: string;     // "12:00"
    course: string;  // "BİL205 Ayrık İşlemsel Yapılar"
    year: number | undefined;      // sınıf
    shift: "I" | "II" | undefined; // öğretim türü
    who: string;
    room: string;
}
export interface ScheduleData {
    semester: string;
    pdfUrl: string;
    sessions: ScheduleSession[];
}

const slug = (s: string) => s.toLocaleLowerCase("tr").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "");
const unique = <T>(items: T[]) => [...new Set(items)];

/** Ders kodundaki ilk rakam sınıfı verir (BİL201 → 2, UTÜR1001 → 1). Tablonun sınıfı: çoğunluk. */
function tableYear(codes: (string | undefined)[]): number | undefined {
    const counts = new Map<number, number>();
    for (const code of codes) {
        const digit = code ? Number(/\d/.exec(code)?.[0]) : NaN;
        if (digit >= 1 && digit <= 4) counts.set(digit, (counts.get(digit) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
}

/** PDF metnini ders bazında ve gün bazında belgelere çevirir. names: Bologna'dan "kod → düzgün ders adı" */
export function parseSchedule(
    text: string,
    pdfUrl: string,
    names: Map<string, string>,
): { docs: CrawledDoc[]; data: ScheduleData } {
    const m = SEMESTER.exec(text);
    const semester = m ? `${m[1]} ${SEASON[m[2] ?? ""] ?? m[2]}` : "Güncel";

    // 1) Satırları tablolara ayır
    const tables: { row: RegExpExecArray }[][] = [];
    for (const line of text.split("\n").map((l) => l.trim())) {
        if (TABLE_HEADER.test(line)) { tables.push([]); continue; }
        const row = ROW.exec(line);
        if (row) (tables.at(-1) ?? (tables.push([]), tables[0]!)).push({ row });
    }

    // 2) Her tablonun sınıfını ve öğretim türünü bul: aynı sınıfın ilk tablosu I., sonraki II. öğretim
    const seen = new Map<number, number>();
    const courses = new Map<string, Course>();
    const byDay = new Map<string, { time: string; line: string }[]>();
    const sessions: ScheduleSession[] = [];
    for (const table of tables) {
        const year = tableYear(table.map((t) => t.row[1]));
        const nth = year ? (seen.get(year) ?? 0) + 1 : 0;
        if (year) seen.set(year, nth);
        const shift = year ? (nth === 1 ? "I" : "II") : undefined;
        const group = year ? `${year}. sınıf, ${shift}. öğretim` : "sınıfı belirsiz";

        for (const { row } of table) {
            const [, code, rawName = "", instructor, mode, day = "", time = "", room = ""] = row;
            const key = code ?? slug(rawName);
            // Yazım hataları düzeltilir, konum eklenir: "Bilgisyar 3" → "Bilgisayar 3 dersliği (B blok, 3. kat)"
            const place = describeRoom(room);
            const course = courses.get(key) ?? {
                code,
                name: (code && names.get(code)) || rawName.replace(/\s*\(?ŞUBE \d+\)?/u, ""),
                sessions: [],
            };
            course.sessions.push({ rawName, instructor, mode, day, time, room: place, group });
            courses.set(key, course);

            const label = course.code ? `${course.code} ${course.name}` : course.name;
            const who = instructor ?? mode ?? "sorumlu belirtilmemiş";
            const list = byDay.get(day) ?? [];
            list.push({ time, line: `- ${time} · ${label} (${group}) · ${who} · derslik: ${place}` });
            byDay.set(day, list);
            const [start = "", end = ""] = time.split("-");
            sessions.push({ day, start, end, course: label, year, shift, who, room: place });
        }
    }

    // 3) Ders belgeleri: "dersi kim veriyor, ne zaman, nerede"
    const courseDocs = [...courses.entries()].map(([key, c]): CrawledDoc => {
        const label = c.code ? `${c.code} ${c.name}` : c.name;
        const title = `${label} - ${semester} Yarıyılı Ders Programı`;
        const instructors = unique(c.sessions.flatMap((s) => (s.instructor ? [s.instructor] : [])));
        const modes = unique(c.sessions.flatMap((s) => (s.mode ? [s.mode.toLocaleLowerCase("tr")] : [])));
        const who = instructors.length > 0
            ? `${label} dersini ${semester} yarıyılında ${instructors.join(" ve ")} veriyor.`
            : modes.length > 0
                ? `${label} dersi ${semester} yarıyılında ${modes.join(" / ")} olarak veriliyor.`
                : `${label} dersinin ${semester} yarıyılındaki sorumlusu ders programında belirtilmemiş.`;
        const sessions = c.sessions.map((s) => {
            const extra = [s.group, s.rawName, s.instructor].filter(Boolean).join("; ");
            return `- ${s.day} ${s.time}, derslik: ${s.room} (${extra})`;
        });
        return {
            source: `program:${key}`,
            title,
            url: `${pdfUrl}#${encodeURIComponent(key)}`,
            text: [
                `# ${title}`,
                who,
                `Ders saatleri ve derslikler:\n${sessions.join("\n")}`,
                `Kaynak: bölümün ${semester} yarıyılı haftalık ders programı.`,
            ].join("\n\n"),
            files: [],
        };
    });

    // 4) Gün belgeleri: "Salı 10:00'da hangi dersler var?" gibi sorular için o günün tüm dersleri saat sırasıyla
    const dayDocs = DAYS.filter((d) => byDay.has(d)).map((day): CrawledDoc => {
        const title = `${day} Günü Ders Programı - ${semester} Yarıyılı`;
        const lines = (byDay.get(day) ?? []).toSorted((a, b) => a.time.localeCompare(b.time)).map((x) => x.line);
        return {
            source: `program:gun-${slug(day)}`,
            title,
            url: `${pdfUrl}#gun-${encodeURIComponent(slug(day))}`,
            text: [
                `# ${title}`,
                `${semester} yarıyılında ${day} günü yapılan tüm dersler (başlangıç saatine göre sıralı; saat aralığı, ders, sınıf ve öğretim türü, öğretim elemanı, derslik):`,
                lines.join("\n"),
            ].join("\n\n"),
            files: [],
        };
    });

    return { docs: [...courseDocs, ...dayDocs], data: { semester, pdfUrl, sessions } };
}

/** Ders programı PDF'ini indirir; ders ve gün belgeleri ile süzme için yapılandırılmış veriyi döndürür. */
export async function crawlSchedule(
    pdfUrl: string,
    names: Map<string, string>,
): Promise<{ docs: CrawledDoc[]; data: ScheduleData }> {
    const res = await fetch(pdfUrl, { headers: { "User-Agent": USER_AGENT } });
    if (!res.ok) throw new Error(`${pdfUrl}: HTTP ${res.status}`);
    const parser = new PDFParse({ data: new Uint8Array(await res.arrayBuffer()) });
    try {
        const result = await parser.getText();
        const parsed = parseSchedule(result.pages.map((p) => p.text).join("\n"), pdfUrl, names);
        // Resim olarak basılmış (metinsiz) PDF'te hiç satır çıkmaz: eski kayıtlar silinmesin diye hata ver
        if (parsed.data.sessions.length === 0) {
            throw new Error(`${pdfUrl}: ders satırı bulunamadı (PDF metin içermiyor olabilir)`);
        }
        return parsed;
    } finally {
        await parser.destroy();
    }
}