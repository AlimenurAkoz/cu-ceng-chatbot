import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { CourseInfo } from "../crawler/fetchBologna.js";
import { loadSchedule } from "./schedule.js";
import { fold, pickTopic } from "./topics.js";

/** npm run crawl bu dosyayı yazar; sunucu ilk ihtiyaçta okur */
export const COURSES_FILE = resolve(import.meta.dirname, "../../../data/crawled/dersler.json");

/** Soru "ders listesi" sorusu mu: "ders" + liste isteyen bir ifade birlikte geçmeli */
const COURSE_WORD = /(?<![a-z])ders/;
const LIST_INTENT = /hangi|neler|nelerdir|var mi|varmi|liste|ilgili ders|ile ilgili|alabilirim|secebilirim/;
/** Soruda ders kodu varsa tek bir ders soruluyordur ("BİL403S kimin dersi?"), liste verilmez */
const COURSE_CODE = /(?<![a-z])[a-z]{2,5}\d{3,4}[a-z]?(?![a-z0-9])/;

/**
 * Amaç/içerik eşleşmesine (ikinci liste) katılmayan dersler: içerikleri bütün alanları saydığı için
 * her konuda çıkıyorlardı (staj dersi, giriş dersi, mesleki İngilizce, bitirme ödevi)
 */
const SURVEY_COURSES = /mesleki egitim|bilgisayar bilimlerine giris|mesleki ingilizce|bitirme/;

/** Genel eşleştirmede ders adı sayılmayacak soru kelimeleri */
const STOP = /^(ders|hangi|neler|nedir|ilgi|olan|var|veri(lm|yo)|alabil|secebil|secmel|zorunl|yariyil|donem|sinif|bolum|liste|konu|uzerine|acaba|icin|mevcut|toplam|teknik|kimler|kim)/;

let cache: CourseInfo[] | null | undefined;
function loadCourses(): CourseInfo[] | undefined {
    if (cache === undefined) {
        cache = existsSync(COURSES_FILE) ? (JSON.parse(readFileSync(COURSES_FILE, "utf8")) as CourseInfo[]) : null;
    }
    return cache ?? undefined;
}
export function setCoursesForTest(data: CourseInfo[] | null): void {
    cache = data;
}

/** Aynı ders birden fazla yarıyılın seçmeli grubunda olabilir: ders koduna göre birleştirilir */
function uniqueCourses(courses: CourseInfo[]): (CourseInfo & { semesters: number[] })[] {
    const byCode = new Map<string, CourseInfo & { semesters: number[] }>();
    for (const c of courses) {
        const seen = byCode.get(c.code);
        if (seen) {
            if (!seen.semesters.includes(c.semester)) seen.semesters.push(c.semester);
            if (seen.aim === "" && c.aim) Object.assign(seen, { aim: c.aim, content: c.content, url: c.url });
        } else {
            byCode.set(c.code, { ...c, semesters: [c.semester] });
        }
    }
    return [...byCode.values()];
}

/** Ders programına göre bu dönem kimin verdiği ("BİL403S ..." ile başlayan ders saatleri) */
function thisTerm(c: CourseInfo & { semesters: number[] }): string {
    const schedule = loadSchedule();
    if (!schedule) return "";
    const who = [
        ...new Set(schedule.sessions.filter((s) => s.course.startsWith(`${c.code} `)).map((s) => s.who)),
    ];
    if (who.length > 0) {
        const named = who.filter((w) => w !== "sorumlu belirtilmemiş");
        return ` · ${schedule.semester}: ${named.length > 0 ? named.join(", ") : "ders programında var, sorumlu belirtilmemiş"}`;
    }
    // Güz programındayken bahar yarıyılı (çift numaralı) dersin programda olmaması normaldir
    const otherTerm = /güz/i.test(schedule.semester) && c.semesters.every((n) => n % 2 === 0);
    return otherTerm
        ? ` · bahar yarıyılı dersi (${schedule.semester} ders programında yok)`
        : ` · ${schedule.semester} ders programında yok`;
}

function line(c: CourseInfo & { semesters: number[] }): string {
    const semesters = c.semesters.toSorted((a, b) => a - b).map((n) => `${n}.`).join(", ");
    const group = c.group ? ` (${c.group})` : "";
    return `- ${c.code} ${c.name}: ${semesters} yarıyıl, ${c.type.toLocaleLowerCase("tr")}${group}, ${c.ects} AKTS${thisTerm(c)}`;
}

export interface CourseAnswer {
    answer: string;
    sources: { source: string; title: string }[];
}

/**
 * "Yapay zekâ dersleri hangileri?" gibi sorulara cevabı doğrudan kod yazar, model çağrılmaz.
 * İki liste: adı konuyla eşleşen dersler ve (konu sözlüğünde varsa) amacında/içeriğinde konu geçen diğer dersler.
 * Şu durumlarda undefined döner ve soru normal aramaya gider:
 * - soru ders listesi sorusu değilse ya da soruda ders kodu varsa,
 * - konu tanınmadıysa ve sorudaki kelimeler hiçbir ders adıyla eşleşmediyse,
 * - hiç ders bulunamadıysa (soru başka bir şey soruyor olabilir; model belgelerle cevaplasın).
 */
export function courseAnswer(question: string): CourseAnswer | undefined {
    const q = fold(question);
    if (!COURSE_WORD.test(q) || !LIST_INTENT.test(q) || COURSE_CODE.test(q)) return undefined;
    const all = loadCourses();
    if (!all || all.length === 0) return undefined;
    const courses = uniqueCourses(all);

    const topic = pickTopic(q, "course");
    const isWord = (w: string) => w.length >= 4 && !STOP.test(w);
    const words = q.split(/[^a-z0-9]+/).filter(isWord);
    if (!topic && words.length === 0) return undefined; // "5. yarıyıl seçmeli dersler neler?" gibi: ders planı cevaplasın
    const stems = words.map((w) => w.slice(0, 5));

    const byName = courses.filter((c) => {
        const name = fold(c.name);
        return topic?.course ? topic.course.test(name) : stems.every((w) => name.includes(w));
    });
    const content = topic?.content;
    const byContent = content
        ? courses.filter(
              (c) => !byName.includes(c) && !SURVEY_COURSES.test(fold(c.name)) && content.test(fold(`${c.aim} ${c.content}`)),
          )
        : [];
    if (byName.length === 0 && byContent.length === 0) return undefined;

    // Gösterimde öğrencinin yazdığı Türkçe kelimeler kullanılır ("bulut bilisim" değil "bulut bilişim")
    const typed = question.toLocaleLowerCase("tr").split(/[^\p{L}\p{N}]+/u).filter((w) => isWord(fold(w)));
    const raw = topic?.name ?? typed.join(" ");
    const what = raw.charAt(0).toLocaleUpperCase("tr") + raw.slice(1);
    const parts: string[] = [];
    if (byName.length > 0) {
        parts.push(`${what} ile ilgili dersler (ders adına göre, ${byName.length} ders):\n${byName.map(line).join("\n")}`);
    }
    if (byContent.length > 0) {
        const head = byName.length > 0 ? "Amacında veya içeriğinde bu konu geçen diğer dersler" : `Amacında veya içeriğinde "${what}" geçen dersler`;
        parts.push(`${head} (Bologna bilgi paketine göre, ${byContent.length} ders):\n${byContent.map(line).join("\n")}`);
    }

    return {
        answer: parts.join("\n\n"),
        sources: [...byName, ...byContent].map((c) => ({ source: c.url, title: `${c.code} ${c.name} - Ders Bilgi Paketi` })),
    };
}