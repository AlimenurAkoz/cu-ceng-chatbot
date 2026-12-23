import { resolve } from "node:path";
import { JsonFile } from "./jsonFile.js";
import { fold, pickTopic } from "./topics.js";

export const AREAS_FILE = resolve(import.meta.dirname, "../../../data/crawled/hoca-alanlari.json");
export const AREA_INDEX_URL = "https://avesis.cumhuriyet.edu.tr/#bolum-alanlar";

export interface StaffAreas {
    name: string;
    link: string;
    areas: Record<string, string>;
}

const INTENT = /alan|calis|arastir|uzman|ilgilen/;
const WHO = /hoca|kim|ogretim|akademisyen|danisman/;

const STOP = /^(alan|calis|arastir|ilgilen|uzman|hoca|kim|hangi|olan|var|bolum|ogretim|akademisyen|danisman|konu|uzerine|yapan|bilgisayar|muhendis|ders|neler|nedir|kimler|mevcut|acaba|icin|olarak|yapmak|kime|hangisi|veren)/;

const areasFile = new JsonFile<StaffAreas[]>(AREAS_FILE);
export function setAreasForTest(data: StaffAreas[] | null): void {
    areasFile.setForTest(data);
}

const areaItems = (s: StaffAreas) => {
    const own = s.areas["Araştırma alanları"];
    const values = own ? [own] : Object.values(s.areas);
    return [...new Set(values.flatMap((v) => v.split(",").map((x) => x.trim()).filter(Boolean)))];
};

const surname = (name: string) => fold(name.split(/\s+/).at(-1) ?? "");

export interface AreaAnswer {
    answer: string;
    sources: { source: string; title: string }[];
}

export function areaAnswer(question: string): AreaAnswer | undefined {
    const q = fold(question);
    if (!INTENT.test(q) || !WHO.test(q)) return undefined;
    const staff = areasFile.get();
    if (!staff || staff.length === 0) return undefined;
    if (staff.some((s) => new RegExp(`(?<![a-z])${surname(s.name)}`).test(q))) return undefined;

    // Önce bilinen konu; yoksa sorudaki kelimeler (ilk 5 harf) aynı alan adında birlikte geçmeli
    const topic = pickTopic(q, "area");
    const words = q.split(/[^a-z0-9]+/).filter((w) => w.length >= 4 && !STOP.test(w));
    const stems = words.map((w) => w.slice(0, 5));
    const matches = (item: string) => {
        const f = fold(item);
        return topic?.area ? topic.area.test(f) : stems.length > 0 && stems.every((w) => f.includes(w));
    };
    const indexSource = [{ source: AREA_INDEX_URL, title: "Bölüm Hocalarının Araştırma Alanları (AVESİS)" }];

    // Konu yoksa tüm liste
    if (!topic && words.length === 0) {
        const all = staff.map((s) => `- ${s.name}: ${areaItems(s).join(", ") || "AVESİS'te belirtilmemiş"}`);
        return { answer: `Bölüm hocalarının AVESİS'teki araştırma alanları:\n${all.join("\n")}`, sources: indexSource };
    }

    const hits = staff.flatMap((s) => {
        const items = areaItems(s).filter(matches);
        return items.length > 0 ? [{ s, items }] : [];
    });
    const raw = topic?.name ?? words.join(" ");
    const what = raw.charAt(0).toLocaleUpperCase("tr") + raw.slice(1);
    if (hits.length === 0) {
        if (!topic) return undefined;
        return {
            answer: `AVESİS'te "${what}" alanını araştırma alanı olarak belirten bir hoca bulunmuyor. ` +
                `Tüm hocaların alanlarını görmek için "Hocaların çalışma alanları neler?" diye sorabilirsiniz.`,
            sources: indexSource,
        };
    }
    const lines = hits.map(({ s, items }) => `- ${s.name}: ${items.join(", ")}`);
    return {
        answer: `${what} alanında çalışan hocalar (AVESİS araştırma alanlarına göre, ${hits.length} kişi):\n${lines.join("\n")}`,
        sources: hits.map(({ s }) => ({ source: s.link, title: `${s.name} - AVESİS profili` })),
    };
}