import { load, type CheerioAPI } from "cheerio";
import { sleep, type CrawledDoc } from "./fetchSite.js";
import { REQUEST_DELAY_MS, USER_AGENT } from "./sources.js";

/**
 * AVESİS profil ana sayfasından herkese açık akademik bilgiler: kurum, araştırma alanları, metrikler.
 * robots.txt: profil sayfaları serbest; /indir, /download ve /resume/publication... grafikleri yasak (kullanılmıyor).
 * Biyografi ve iletişim alınmaz (kişisel bilgi; iletişim zaten bölüm sitesinde).
 */
export interface Profile {
    name: string; // bölüm sitesindeki güncel unvanlı ad
    link: string; // https://avesis.cumhuriyet.edu.tr/htakci
}

const AREA_LABELS: [label: string, title: string][] = [
    ["Avesis Araştırma Alanları", "Araştırma alanları"],
    ["WoS Araştırma Alanları", "Web of Science araştırma alanları"],
    ["Scopus Araştırma Alanları", "Scopus araştırma alanları"],
];
/** Gösterilecek metrikler (sayfadaki başlıkla birebir) */
const METRICS = ["Yayın", "Yayın (WoS)", "Yayın (Scopus)", "Toplam Atıf Sayısı", "H-İndeks (WoS)", "H-İndeks (Scopus)", "Proje", "Tez Danışmanlığı"];

const clean = (s: string) => s.replace(/\s+/g, " ").trim();
const isAllowed = (url: URL) => /^\/[\w.-]+\/?$/.test(url.pathname); // sadece /kullaniciadi

function labelled($: CheerioAPI, label: string): string {
    const strong = $("strong").filter((_, el) => clean($(el).text()).replace(/:$/, "") === label).first();
    return clean(strong.next("span").text());
}

export interface AvesisInfo {
    name: string;
    link: string;
    unit: string;
    areas: Map<string, string>; // başlık → alanlar
    metrics: [string, string][];
}

export function parseProfile(html: string, profile: Profile): AvesisInfo {
    const $ = load(html);
    const corp = $(".corporateInformation").first().clone();
    corp.children().remove(); // içteki "deneyim" açılır kutusu
    const areas = new Map<string, string>();
    for (const [label, title] of AREA_LABELS) {
        const value = labelled($, label);
        if (value) areas.set(title, value);
    }
    const metrics: [string, string][] = [];
    $(".metrics-title").each((_, el) => {
        const title = clean($(el).text());
        // Sayı ya başlığın hemen yanında ya da bir alt kutuda duruyor
        const box = $(el).parent();
        const value = clean(box.find(".metrics-count").first().text());
        if (METRICS.includes(title) && value) metrics.push([title, value]);
    });
    return { ...profile, unit: clean(corp.text()), areas, metrics };
}

/** "Yapay zekâ çalışan hoca kim?" gibi sorular için tüm hocaların alanları tek belgede */
export function areaIndexDoc(infos: AvesisInfo[]): CrawledDoc {
    const title = "Bölüm Hocalarının Araştırma Alanları (AVESİS) - Alana Göre Hoca Listesi";
    const lines = infos.map((i) => `- ${i.name}: ${i.areas.get("Araştırma alanları") ?? i.areas.get("Web of Science araştırma alanları") ?? "belirtilmemiş"}`);
    return {
        source: "avesis:alanlar",
        title,
        url: "https://avesis.cumhuriyet.edu.tr/#bolum-alanlar",
        text: [`# ${title}`, "Bilgisayar Mühendisliği bölümündeki her öğretim elemanının AVESİS'teki araştırma alanları:", lines.join("\n")].join("\n\n"),
        files: [],
    };
}

export async function crawlAvesis(profiles: Profile[]): Promise<{ infos: AvesisInfo[]; errors: string[] }> {
    const infos: AvesisInfo[] = [];
    const errors: string[] = [];
    for (const profile of profiles) {
        try {
            const url = new URL(profile.link.replace(/^http:/, "https:"));
            if (url.hostname !== "avesis.cumhuriyet.edu.tr" || !isAllowed(url)) throw new Error(`izin verilmeyen adres: ${profile.link}`);
            // Node fetch kendiliğinden "Accept-Language: *" gönderiyor; AVESİS buna HTTP 500 dönüyor.
            const res = await fetch(url, {
                headers: {
                    "User-Agent": USER_AGENT,
                    "Accept": "text/html,application/xhtml+xml",
                    "Accept-Language": "tr-TR,tr;q=0.9,en;q=0.8",
                },
            });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            infos.push(parseProfile(await res.text(), { ...profile, link: url.href.replace(/\/$/, "") }));
        } catch (err) {
            errors.push(`AVESİS ${profile.name}: ${err instanceof Error ? err.message : String(err)}`);
        }
        await sleep(REQUEST_DELAY_MS);
    }
    return { infos, errors };
}