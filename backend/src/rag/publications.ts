import { resolve } from "node:path";
import type { Publication } from "../crawler/fetchAvesis.js";
import { JsonFile } from "./jsonFile.js";
import { fold, pickTopic } from "./topics.js";

/** npm run crawl bu dosyayı yazar; sunucu her soruda dosyanın değişip değişmediğine bakar */
export const PUBLICATIONS_FILE = resolve(import.meta.dirname, "../../../data/crawled/hoca-yayinlari.json");

export interface StaffPublications {
    name: string;
    link: string; // AVESİS profili
    publications: Publication[];
}

const pubFile = new JsonFile<StaffPublications[]>(PUBLICATIONS_FILE);
export function setPublicationsForTest(data: StaffPublications[] | null): void {
    pubFile.setForTest(data);
}

/** Soru yayın sorusu mu */
const PUB_INTENT = /yayin|makale|bildiri|kitap|(?<![a-z])eser/;
/** Soruda istenen yayın türü (yoksa hepsi) */
const KINDS: [question: RegExp, kind: RegExp, label: string][] = [
    [/makale/, /makale/i, "makale"],
    [/bildiri/, /bildiri/i, "bildiri"],
    [/kitap/, /kitap/i, "kitap / kitap bölümü"],
];
/** Konu sözlüğünde olmayan kelimelerle aramada sayılmayacak soru kelimeleri */
const STOP = /^(yayin|makale|bildiri|kitap|eser|hoca|ogretim|alan|konu|uzerine|ilgili|hangi|neler|nedir|kimler|listesi|liste|calis|yapti|yazdi|yeni|tum|hepsi|toplam|sayisi|var|olan|acaba|icin|son|prof|doc|ogr|uyesi|gor)/;

const LIST_LIMIT = 15;   // konuya göre listede en fazla bu kadar yayın gösterilir
const LATEST_LIMIT = 10; // genel soruda son bu kadar yayın gösterilir

const shortVenue = (p: Publication) => p.venue.split(",")[0]?.trim() ?? "";
/** "Hakemli Bilimsel Toplantılarda Yayımlanmış Bildiriler" → "bildiri" */
const kindLabel = (kind: string) =>
    /makale/i.test(kind) ? "makale" : /bildiri/i.test(kind) ? "bildiri" : /kitap/i.test(kind) ? "kitap" : kind.toLocaleLowerCase("tr");
const line = (p: Publication) => `- ${p.title} · ${shortVenue(p)}, ${p.year ?? "yıl yok"} (${kindLabel(p.kind)})`;
const byYear = (list: Publication[]) => list.toSorted((a, b) => (b.year ?? 0) - (a.year ?? 0));

/** Türlere göre toplamlar: "35 makale, 44 bildiri, 10 kitap" */
function counts(pubs: Publication[]): string {
    const map = new Map<string, number>();
    for (const p of pubs) map.set(kindLabel(p.kind), (map.get(kindLabel(p.kind)) ?? 0) + 1);
    return [...map].map(([k, n]) => `${n} ${k}`).join(", ");
}

/** Soruda soyadı geçen hoca (aynı soyadlı iki hoca varsa adıyla birlikte eşleşmeli) */
function findPerson(q: string, staff: StaffPublications[]): StaffPublications | undefined {
    const tokens = (name: string) => fold(name).split(/[\s.]+/).filter((w) => w.length > 1);
    const has = (w: string) => new RegExp(`(?<![a-z])${w}`).test(q);
    const bySurname = staff.filter((s) => has(tokens(s.name).at(-1) ?? "#"));
    if (bySurname.length <= 1) return bySurname[0];
    return bySurname.find((s) => tokens(s.name).slice(0, -1).some(has));
}

export interface PublicationAnswer {
    answer: string;
    sources: { source: string; title: string }[];
}

/**
 * "X hocanın yayınları neler?" ve "X hocanın Y alanındaki yayınları neler?" sorularına cevabı kod yazar.
 * Sadece yayın başlıklarına bakılır (özetler için her yayının sayfasını açmak gerekirdi).
 * Soru yayın sorusu değilse ya da soruda bir hoca adı yoksa undefined döner.
 */
export function publicationAnswer(question: string): PublicationAnswer | undefined {
    const q = fold(question);
    if (!PUB_INTENT.test(q)) return undefined;
    const staff = pubFile.get();
    if (!staff || staff.length === 0) return undefined;
    const person = findPerson(q, staff);
    if (!person || person.publications.length === 0) return undefined;

    const sources = [{ source: `${person.link}/yayinlar`, title: `${person.name} - AVESİS Yayınlar` }];
    const kind = KINDS.find(([re]) => re.test(q));
    const pool = kind ? person.publications.filter((p) => kind[1].test(p.kind)) : person.publications;
    const typeText = kind ? kind[2] : "yayın";

    // Konu: sözlükten, yoksa sorudaki (hoca adı ve soru kelimeleri dışındaki) kelimeler başlıkta aranır
    const nameWords = new Set(fold(person.name).split(/[\s.]+/));
    const topic = pickTopic(q, "pub");
    const words = q
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length >= 4 && !STOP.test(w) && ![...nameWords].some((n) => n.length > 1 && w.startsWith(n)));
    const header = `${person.name} (AVESİS'e göre toplam: ${counts(person.publications)})`;

    if (!topic && words.length === 0) {
        const latest = byYear(pool).slice(0, LATEST_LIMIT);
        return {
            answer: `${header}\n\nEn yeni ${latest.length} ${typeText}:\n${latest.map(line).join("\n")}` +
                (pool.length > latest.length ? `\n\nTamamı (${pool.length} ${typeText}) AVESİS'teki yayın listesinde.` : ""),
            sources,
        };
    }

    const stems = words.map((w) => w.slice(0, 5));
    const matches = (p: Publication) => {
        const t = fold(p.title);
        return topic?.pub ? topic.pub.test(t) : stems.every((s) => t.includes(s));
    };
    const found = byYear(pool.filter(matches));
    const typed = question.toLocaleLowerCase("tr").split(/[^\p{L}\p{N}]+/u).filter((w) => words.includes(fold(w)));
    const what = topic?.name ?? typed.join(" ");
    if (found.length === 0) {
        return {
            answer: `${header}\n\nBaşlığında "${what}" ile ilgili bir ifade geçen ${typeText} bulunamadı. ` +
                `Bu arama sadece yayın başlıklarına bakar; konusu başlıkta geçmeyen yayınlar için AVESİS'teki listeye bakabilirsiniz.`,
            sources,
        };
    }
    const shown = found.slice(0, LIST_LIMIT);
    return {
        answer: `${header}\n\nBaşlığında "${what}" ile ilgili ifade geçen ${found.length} ${typeText} (en yeniden eskiye):\n` +
            shown.map(line).join("\n") +
            (found.length > shown.length ? `\n\nİlk ${shown.length} tanesi gösterildi; tamamı AVESİS'teki yayın listesinde.` : ""),
        sources,
    };
}