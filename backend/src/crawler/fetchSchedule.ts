import { PDFParse } from "pdf-parse";
import type { CrawledDoc } from "./fetchSite.js";
import { USER_AGENT } from "./sources.js";

const DAYS = "Pazartesi|Salı|Çarşamba|Perşembe|Cuma|Cumartesi";
const TITLES = "Prof\\. Dr\\.|Doç\\. Dr\\.|Dr\\. Öğr\\. Üyesi|Öğr\\. Gör\\.|Arş\\. Gör\\.";
/** Kod (yoksa boş) + ders adı + [öğretim elemanı | Uzaktan Eğitim | Çevrimiçi] + gün + saat + derslik */
const ROW = new RegExp(
    `^(?:([A-ZÇĞİÖŞÜ]+\\d+[A-Z]?)\\s+)?(.+?)\\s+(?:((?:${TITLES})\\s.+?)|(Uzaktan Eğitim|Çevrimiçi))?\\s*(${DAYS})\\s+(\\d{2}:\\d{2}-\\d{2}:\\d{2})\\s+(.+)$`,
    "u",
);
const SEMESTER = /(\d{4}-\d{4}) ÖĞRETİM YILI (GÜZ|BAHAR|YAZ) YARIYILI/u;
const SEASON: Record<string, string> = { GÜZ: "Güz", BAHAR: "Bahar", YAZ: "Yaz" };

interface Session { rawName: string; instructor: string | undefined; mode: string | undefined; day: string; time: string; room: string; }
interface Course { code: string | undefined; name: string; sessions: Session[]; }

const slug = (s: string) => s.toLocaleLowerCase("tr").replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "");
const unique = <T>(items: T[]) => [...new Set(items)];

/** PDF metnini ders bazında belgelere çevirir. names: Bologna'dan gelen "kod → düzgün ders adı" eşlemesi */
export function parseSchedule(text: string, pdfUrl: string, names: Map<string, string>): CrawledDoc[] {
    const m = SEMESTER.exec(text);
    const semester = m ? `${m[1]} ${SEASON[m[2] ?? ""] ?? m[2]}` : "Güncel";
    const courses = new Map<string, Course>();

    for (const line of text.split("\n").map((l) => l.trim())) {
        const r = ROW.exec(line);
        if (!r) continue;
        const [, code, rawName = "", instructor, mode, day = "", time = "", room = ""] = r;
        const key = code ?? slug(rawName);
        const course = courses.get(key) ?? {
            code,
            name: (code && names.get(code)) || rawName.replace(/\s*\(?ŞUBE \d+\)?/u, ""),
            sessions: [],
        };
        course.sessions.push({ rawName, instructor, mode, day, time, room: room.trim() });
        courses.set(key, course);
    }

    return [...courses.entries()].map(([key, c]) => {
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
            const extra = [s.rawName, s.instructor].filter(Boolean).join(", ");
            return `- ${s.day} ${s.time}, derslik: ${s.room} (${extra})`;
        });
        return {
            source: `program:${key}`,
            title,
            url: `${pdfUrl}#${encodeURIComponent(key)}`,
            text: [
                `# ${title}`,
                who,
                `Ders saatleri ve derslikler (I. ve II. öğretim birlikte):\n${sessions.join("\n")}`,
                `Kaynak: bölümün ${semester} yarıyılı haftalık ders programı.`,
            ].join("\n\n"),
            files: [],
        };
    });
}

/** Ders programı PDF'ini indirir, ders bazında belgelere çevirir. */
export async function crawlSchedule(pdfUrl: string, names: Map<string, string>): Promise<CrawledDoc[]> {
    const res = await fetch(pdfUrl, { headers: { "User-Agent": USER_AGENT } });
    if (!res.ok) throw new Error(`${pdfUrl}: HTTP ${res.status}`);
    const parser = new PDFParse({ data: new Uint8Array(await res.arrayBuffer()) });
    try {
        const result = await parser.getText();
        const docs = parseSchedule(result.pages.map((p) => p.text).join("\n"), pdfUrl, names);
        // Resim olarak basılmış (metinsiz) PDF'te hiç satır çıkmaz: eski kayıtlar silinmesin diye hata ver
        if (docs.length === 0) throw new Error(`${pdfUrl}: ders satırı bulunamadı (PDF metin içermiyor olabilir)`);
        return docs;
    } finally {
        await parser.destroy();
    }
}