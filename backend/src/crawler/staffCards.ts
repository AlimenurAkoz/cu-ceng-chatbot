import type { AvesisInfo } from "./fetchAvesis.js";
import type { ScheduleData, ScheduleSession } from "./fetchSchedule.js";
import type { CrawledDoc, StaffInfo } from "./fetchSite.js";
import { describeOffice } from "./locations.js";

/**
 * Hoca kartı: bir hocanın bilgileri tek belgede toplanır.
 * İletişim ve oda → bölüm sitesi, araştırma alanları ve metrikler → AVESİS, bu dönem verdiği dersler → ders programı.
 */
const TITLE = /^(Prof\.\s*Dr\.|Doç\.\s*Dr\.|Dr\.\s*Öğr\.\s*Üyesi|Öğr\.\s*Gör\.(\s*Dr\.)?|Arş\.\s*Gör\.(\s*Dr\.)?)\s*/u;

const fold = (s: string) =>
    s.toLocaleLowerCase("tr")
        .replace(/ç/g, "c").replace(/ğ/g, "g").replace(/ı/g, "i")
        .replace(/ö/g, "o").replace(/ş/g, "s").replace(/ü/g, "u")
        .replace(/\./g, "").trim();

/** Unvansız ad parçaları: "Prof. Dr. A. Gürkan Yüksek" → ["a", "gurkan", "yuksek"] */
const nameTokens = (name: string) => fold(name.replace(TITLE, "")).split(/\s+/).filter(Boolean);

/** Soyad aynı ve ilk ad aynı (ya da biri diğerinin baş harfi) ise aynı kişi: "A. Gürkan Yüksek" = "Ahmet Gürkan YÜKSEK" */
export function samePerson(a: string, b: string): boolean {
    const x = nameTokens(a);
    const y = nameTokens(b);
    if (x.length < 2 || y.length < 2 || x.at(-1) !== y.at(-1)) return false;
    const [g1 = "", g2 = ""] = [x[0], y[0]];
    return g1 === g2 || (g1.length === 1 && g2.startsWith(g1)) || (g2.length === 1 && g1.startsWith(g2));
}

const slug = (s: string) => fold(s.replace(TITLE, "")).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function courseLines(sessions: ScheduleSession[]): string[] {
    const byCourse = new Map<string, string[]>();
    for (const s of sessions) {
        const key = `${s.course} (${s.year ?? "?"}. sınıf, ${s.shift ?? "?"}. öğretim)`;
        const list = byCourse.get(key) ?? [];
        list.push(`${s.day} ${s.start}-${s.end}, ${s.room}`);
        byCourse.set(key, list);
    }
    return [...byCourse].map(([course, times]) => `- ${course}: ${times.join("; ")}`);
}

export function staffCardDocs(
    staff: StaffInfo[],
    avesis: AvesisInfo[],
    schedule: ScheduleData | undefined,
    pageUrl: string,
): CrawledDoc[] {
    return staff.map((person) => {
        const info = avesis.find((a) => a.name === person.name);
        const sessions = schedule?.sessions.filter((s) => samePerson(s.who, person.name)) ?? [];
        const title = `${person.name} - Hoca Kartı (iletişim, oda, araştırma alanları, verdiği dersler)`;

        const contact = [
            person.mail && `E-posta: ${person.mail}`,
            person.tel && `Telefon: ${person.tel}`,
            person.office && `Ofis (oda): ${describeOffice(person.office)}`,
        ].filter(Boolean);
        const areas = info ? [...info.areas].map(([k, v]) => `- ${k}: ${v}`) : [];
        const metrics = info?.metrics.map(([k, v]) => `${k}: ${v}`).join("; ");
        // Son yayınlar: model "son yayını ne?" sorusunu karttan cevaplayabilsin (tam liste için kod cevap veriyor)
        const latest = (info?.publications ?? [])
            .toSorted((a, b) => (b.year ?? 0) - (a.year ?? 0))
            .slice(0, 3)
            .map((p) => `- ${p.title} (${p.year ?? "yıl yok"}, ${p.venue.split(",")[0]?.trim()})`);
        const term = schedule ? `${schedule.semester} yarıyılında` : "Bu dönem";

        return {
            source: `hoca:${slug(person.name)}`,
            title,
            url: info?.link ?? person.link ?? `${pageUrl}#${slug(person.name)}`,
            text: [
                `# ${title}`,
                `${person.name}, Bilgisayar Mühendisliği bölümünde görev yapmaktadır.${info?.unit ? ` Kurum bilgisi: ${info.unit}.` : ""}`,
                contact.length > 0 ? `İletişim:\n${contact.map((c) => `- ${c}`).join("\n")}` : "",
                areas.length > 0 ? `Araştırma alanları (AVESİS):\n${areas.join("\n")}` : "Araştırma alanları: AVESİS profilinde belirtilmemiş.",
                metrics ? `Akademik metrikler (AVESİS): ${metrics}.` : "",
                latest.length > 0 ? `Son yayınlarından üçü (AVESİS):\n${latest.join("\n")}` : "",
                sessions.length > 0
                    ? `${term} verdiği dersler:\n${courseLines(sessions).join("\n")}`
                    : `${term} ders programında bu öğretim elemanına ait ders görünmüyor.`,
            ].filter(Boolean).join("\n\n"),
            files: [],
        };
    });
}