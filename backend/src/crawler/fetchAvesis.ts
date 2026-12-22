import { load, type CheerioAPI } from "cheerio";
import { sleep, type CrawledDoc } from "./fetchSite.js";
import { REQUEST_DELAY_MS, USER_AGENT } from "./sources.js";

/**
 * AVESİS profil ana sayfasından herkese açık akademik bilgiler: kurum, araştırma alanları, metrikler.
 * Ayrıca yayın listesi (/kullaniciadi/yayinlar): başlık, yazarlar, yayın yeri ve yıl.
 * robots.txt: profil ve yayın listesi serbest; /indir, /download, /journal, /resume/publication... grafikleri ve
 * /activitycitation yasak (kullanılmıyor; yayınların kendi sayfalarına ve dergi bağlantılarına da gidilmez).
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

const AVESIS_BASE = "https://avesis.cumhuriyet.edu.tr";
// AVESİS bazı metinleri iki kez kodluyor ("&amp;amp;"): cheerio bir katını çözer, kalan katı burada çözülür
const ENTITIES: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'" };
const clean = (s: string) => s.replace(/&(?:amp|lt|gt|quot|#39);/g, (m) => ENTITIES[m] ?? m).replace(/\s+/g, " ").trim();
const isAllowed = (url: URL) => /^\/[\w.-]+\/?$/.test(url.pathname); // sadece /kullaniciadi

function labelled($: CheerioAPI, label: string): string {
    const strong = $("strong").filter((_, el) => clean($(el).text()).replace(/:$/, "") === label).first();
    return clean(strong.next("span").text());
}

/** Yayın listesindeki bir satır */
export interface Publication {
    kind: string;            // bölüm başlığı: "Makaleler", "Hakemli Bilimsel Toplantılarda Yayımlanmış Bildiriler", "Kitaplar" ...
    title: string;
    authors: string;
    venue: string;           // dergi/toplantı/yayınevi satırı
    year: number | undefined;
    url: string;             // yayının AVESİS sayfası
}

export interface AvesisInfo {
    name: string;
    link: string;
    unit: string;
    areas: Map<string, string>; // başlık → alanlar
    metrics: [string, string][];
    publications: Publication[]; // AVESİS'teki sırayla (her bölümde en yeniden eskiye)
}

/** Yayın listesi sayfasını ayrıştırır: her açılır bölüm bir yayın türü, içindeki .pub-item'lar yayınlar */
export function parsePublications(html: string): Publication[] {
    const $ = load(html);
    const pubs: Publication[] = [];
    $(".ol-accordion .ac-item").each((_, section) => {
        // Başlık "Makaleler 35" gibi: sondaki sayı atılır
        const kind = clean($(section).children().first().text()).replace(/\s*\d+$/, "");
        $(section).find(".pub-item").each((_, item) => {
            const link = $(item).find("h3.title a").first();
            const title = clean(link.find("strong").text() || link.text());
            if (!title) return;
            const lines = $(item).find(".description .citation");
            const second = lines.eq(1);
            const venue = clean(second.find("span").first().text() || second.text());
            const years = venue.match(/(?:19|20)\d{2}/g);
            const href = link.attr("href") ?? "";
            pubs.push({
                kind,
                title,
                authors: clean(lines.eq(0).text()),
                venue,
                year: years ? Number(years.at(-1)) : undefined,
                url: href ? new URL(href, AVESIS_BASE).href : "",
            });
        });
    });
    return pubs;
}

async function getHtml(url: URL): Promise<string> {
    // Node fetch kendiliğinden "Accept-Language: *" gönderiyor; AVESİS buna HTTP 500 dönüyor.
    const res = await fetch(url, {
        headers: {
            "User-Agent": USER_AGENT,
            "Accept": "text/html,application/xhtml+xml",
            "Accept-Language": "tr-TR,tr;q=0.9,en;q=0.8",
        },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.text();
}

export function parseProfile(html: string, profile: Profile): Omit<AvesisInfo, "publications"> {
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
            const link = url.href.replace(/\/$/, "");
            const info = parseProfile(await getHtml(url), { ...profile, link });
            await sleep(REQUEST_DELAY_MS);
            // Yayın listesi okunamazsa profil bilgileri yine kullanılır
            let publications: Publication[] = [];
            try {
                publications = parsePublications(await getHtml(new URL(`${link}/yayinlar`)));
            } catch (err) {
                errors.push(`AVESİS yayınları ${profile.name}: ${err instanceof Error ? err.message : String(err)}`);
            }
            infos.push({ ...info, publications });
        } catch (err) {
            errors.push(`AVESİS ${profile.name}: ${err instanceof Error ? err.message : String(err)}`);
        }
        await sleep(REQUEST_DELAY_MS);
    }
    return { infos, errors };
}