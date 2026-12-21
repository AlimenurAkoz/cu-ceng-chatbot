import { FORMS_SOURCE, PAGES, REQUEST_DELAY_MS, SITE_BASE, USER_AGENT, type PageSource } from "./sources.js";

export interface CrawledDoc {
    source: string;
    title: string;
    url: string;
    text: string;
    files: string[];
}

interface Section {
    section_key: string;
    title_tr: string | null;
    content_tr: string | null;
    sort_order: number;
}

interface FormItem {
    title_tr: string;
    description_tr: string | null;
    file_url: string;
    category: string;
    sort_order: number;
}

/** Akademik Personel sayfasındaki kişi kaydı */
interface Person {
    name?: string;
    link?: string;
    mail?: string;
    tel?: string;
    office?: string;
    degree?: string;
    research?: string;
}

/** Ön Şartlı Dersler sayfasındaki ders kaydı */
interface PrereqCourse {
    kodu?: string;
    adi?: string;
    yy?: string;
}

/** Akademik Personel sayfasından doldurulur: soyad (aksansız, küçük harf) → güncel unvanlı ad ve sıralı tam liste */
/** Hoca kartı için bölüm sitesindeki personel bilgisi */
export interface StaffInfo {
    name: string;
    link: string | undefined;   // AVESİS profili
    mail: string | undefined;
    tel: string | undefined;
    office: string | undefined;
}

interface People {
    bySurname: Map<string, string>;
    names: string[];
    staff: StaffInfo[];
}

const SKIP_KEYS = new Set(["id", "icon", "image", "image_url", "color", "sort_order", "order"]);
const FILE_LINK = /(?:https?:\/\/[^\s"'<>)]+|\/(?:downloads|api\/files\/download)\/[^"'<>)\n]+?)\.(?:pdf|docx?)/gi;

export const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function getJson(path: string): Promise<unknown> {
    const res = await fetch(new URL(path, SITE_BASE), {
        headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
    });
    if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
    return res.json();
}

function decodeEntities(s: string): string {
    return s
        .replace(/&nbsp;/g, " ")
        .replace(/&amp;/g, "&")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'");
}

function stripHtml(s: string): string {
    const text = s.replace(/\r\n/g, "\n");
    if (!/<[a-z][\s\S]*?>/i.test(text)) return decodeEntities(text).trim();
    return decodeEntities(
        text
            .replace(/<br\s*\/?>/gi, "\n")
            .replace(/<li[^>]*>/gi, "- ")
            .replace(/<\/(p|div|li|tr|h[1-6])>/gi, "\n")
            .replace(/<\/t[dh]>/gi, " | ")
            .replace(/<[^>]+>/g, ""),
    )
        .replace(/[ \t]+/g, " ")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
}

function flatten(value: unknown): string {
    if (typeof value === "string") return stripHtml(value);
    if (typeof value === "number" || typeof value === "boolean") return String(value);
    if (Array.isArray(value)) {
        return value
            .map((item) => (typeof item === "string" ? `- ${stripHtml(item)}` : flatten(item)))
            .filter((t) => t.length > 0)
            .join("\n\n");
    }
    if (typeof value === "object" && value !== null) {
        return Object.entries(value)
            .filter(([key]) => !SKIP_KEYS.has(key))
            .map(([, v]) => flatten(v))
            .filter((t) => t.length > 0)
            .join("\n");
    }
    return "";
}

function parseJson(raw: string): unknown {
    const trimmed = raw.trim();
    if (!trimmed.startsWith("[") && !trimmed.startsWith("{")) return undefined;
    try {
        return JSON.parse(trimmed);
    } catch {
        return undefined;
    }
}

function contentToText(raw: string): string {
    const json = parseJson(raw);
    return json === undefined ? stripHtml(raw.trim()) : flatten(json);
}

function collectFiles(raw: string): string[] {
    return [...raw.matchAll(FILE_LINK)].map((m) => new URL(m[0], SITE_BASE).href);
}

// ---------- Özel biçimlendirilen sayfalar ----------

/** "Takçı", "TAKCI" → "takci": unvanları farklı yazılmış aynı kişiyi eşleştirmek için */
const fold = (s: string) =>
    s.toLocaleLowerCase("tr")
        .replace(/ç/g, "c").replace(/ğ/g, "g").replace(/ı/g, "i")
        .replace(/ö/g, "o").replace(/ş/g, "s").replace(/ü/g, "u")
        .trim();
const surname = (name: string) => fold(name.split(/\s+/).at(-1) ?? "");

/** "VERİ YAPILARI" → "Veri Yapıları" */
const titleCase = (s: string) =>
    s.toLocaleLowerCase("tr")
        .split(" ")
        .map((w) => (w === "ve" ? w : w.charAt(0).toLocaleUpperCase("tr") + w.slice(1)))
        .join(" ");

/** Akademik Personel: alanları etiketli yazar ve güncel unvanları people'a kaydeder */
function formatPeople(sections: Section[], people: People): string[] {
    const parts: string[] = [];
    for (const section of sections) {
        const list = parseJson(section.content_tr ?? "");
        if (!Array.isArray(list)) continue;
        for (const p of list as Person[]) {
            const name = p.name?.trim();
            if (!name) continue;
            people.bySurname.set(surname(name), name);
            people.names.push(name);
            people.staff.push({
                name,
                link: p.link?.trim() || undefined,
                mail: p.mail?.trim() || undefined,
                tel: p.tel?.trim() || undefined,
                office: p.office?.trim() || undefined,
            });
            const degree = p.degree?.trim();
            const lines = [
                p.mail?.trim() && `E-posta: ${p.mail.trim()}`,
                p.tel?.trim() && `Telefon: ${p.tel.trim()}`,
                p.office?.trim() && `Ofis (oda): ${p.office.trim()}`,
                p.link?.trim() && `AVESİS profili: ${p.link.trim()}`,
                degree && `Son öğrenim (üniversite): ${degree.replace(/\s*\(Devam\)$/i, " (devam ediyor)")}`,
                p.research?.trim() && `Çalışma alanları: ${p.research.trim()}`,
            ].filter(Boolean);
            parts.push(`## ${name}\n${lines.join("\n")}`);
        }
    }
    return parts;
}

/** Danışmanlar: sitedeki eski unvanların yerine Akademik Personel'deki güncel ad yazılır */
function formatAdvisors(sections: Section[], people: People): string[] {
    const lines = sections.flatMap((s) => {
        const listed = s.title_tr?.trim();
        if (!listed) return [];
        const name = people.bySurname.get(surname(listed)) ?? listed;
        const code = s.content_tr?.trim();
        return [`- ${name}${code ? ` (Microsoft Teams ekip kodu: ${code})` : ""}`];
    });
    return [`## Lisans öğrencilerinin danışman öğretim üyeleri\n${lines.join("\n")}`];
}

/** Ön şartlı dersler: JSON satırlarını okunur cümlelere çevirir */
function formatPrereqs(sections: Section[]): string[] {
    const course = (c: PrereqCourse | undefined) =>
        c?.adi ? `${c.kodu ?? ""} ${titleCase(c.adi)}${c.yy ? ` (${c.yy}. yarıyıl)` : ""}`.trim() : "";
    const lines = sections.flatMap((s) => {
        const target = course(parseJson(s.title_tr ?? "") as PrereqCourse | undefined);
        const prereq = course(parseJson(s.content_tr ?? "") as PrereqCourse | undefined);
        return target && prereq ? [`- ${target} dersinin ön şartı: ${prereq} dersi.`] : [];
    });
    return [
        "Aşağıdaki derslerin ön şartı vardır; listede olmayan derslerin bu sayfaya göre ön şartı yoktur.",
        lines.join("\n"),
        "Not: Bu sayfadaki ders kodları 2026 müfredatındaki kodlardan farklı olabilir; dersleri adlarıyla eşleştirin.",
    ];
}

/** Unvan sırası (listede bu sırayla yazılır) */
const RANKS: [prefix: string][] = [["Prof. Dr."], ["Doç. Dr."], ["Dr. Öğr. Üyesi"], ["Öğr. Gör."], ["Arş. Gör."]];

/**
 * "Bölümde hangi hocalar var?" için ayrı, kısa bir belge: tam liste numaralı ve tek parçada durur.
 * (Küçük model gruplu ya da virgüllü listede ilk birkaç kişiyi sayıp duruyordu; numaralı listeyi eksiksiz aktarır.)
 */
function staffListDoc(names: string[]): CrawledDoc {
    const page = PAGES.find((p) => p.slug === "kisiler-akademik");
    const title = "Bölüm Hocaları - Tüm Akademik Kadro Listesi";
    const rankOf = (n: string) => {
        const i = RANKS.findIndex(([prefix]) => n.startsWith(prefix));
        return i === -1 ? RANKS.length : i;
    };
    const sorted = names.toSorted((a, b) => rankOf(a) - rankOf(b)); // stabil: aynı unvanda sitedeki sıra korunur
    const lines = sorted.map((n, i) => `${i + 1}. ${n}`);

    return {
        source: "ceng:kisiler-akademik-liste",
        title,
        url: `${new URL(page?.path ?? "/kisiler/akademik", SITE_BASE).href}#liste`,
        text: [
            `# ${title}`,
            `Bilgisayar Mühendisliği bölümünde toplam ${names.length} öğretim elemanı (hoca) görev yapmaktadır. Listenin tamamı (${names.length} kişi):`,
            lines.join("\n"),
            "Her hocanın e-posta, telefon ve oda (ofis) bilgisi Akademik Personel sayfasındadır.",
        ].join("\n\n"),
        files: [],
    };
}

/** Anlamı yanlış okunabilen bölüm başlıklarına açıklama eklenir */
const HEADING_NOTES: Record<string, string> = {
    // İdari Personel sayfasında eski sekreterler bu başlık altında; model onları hâlâ görevde sanıyordu
    "Emeği Geçenler": "Emeği Geçenler (önceki personel; artık bu görevde değil)",
};

const FORMATTERS: Record<string, (sections: Section[], people: People) => string[]> = {
    "kisiler-akademik": formatPeople,
    "lisans-danisman": formatAdvisors,
    "lisans-onsartli": formatPrereqs,
};

// ---------- Sayfalar ----------

async function fetchPage(page: PageSource, people: People): Promise<CrawledDoc> {
    const data = await getJson(`/api/department-info/${page.slug}`);
    if (!Array.isArray(data)) throw new Error(`${page.slug}: beklenmeyen cevap biçimi`);

    const sections = (data as Section[]).toSorted((a, b) => a.sort_order - b.sort_order);
    const parts: string[] = [`# ${page.title}`];
    const files = sections.flatMap((s) => collectFiles(s.content_tr ?? ""));

    const formatter = FORMATTERS[page.slug];
    if (formatter) {
        parts.push(...formatter(sections, people));
    } else {
        for (const section of sections) {
            const raw = section.content_tr ?? "";
            const body = raw ? contentToText(raw) : "";
            const title = section.title_tr?.trim();
            const heading = title ? (HEADING_NOTES[title] ?? title) : undefined;
            if (heading) parts.push(`## ${heading}`);
            if (body) parts.push(body);
        }
    }

    return {
        source: `ceng:${page.slug}`,
        title: page.title,
        url: new URL(page.path, SITE_BASE).href,
        text: parts.join("\n\n"),
        files: [...new Set(files)],
    };
}

const FORM_CATEGORIES: Record<string, string> = {
    Genel: "Genel öğrenci formları ve dilekçeler",
    Isletme: "İşletmede Mesleki Eğitim (İME, 7+1) formları",
};

async function fetchForms(): Promise<CrawledDoc> {
    const data = await getJson("/api/forms");
    if (!Array.isArray(data)) throw new Error("formlar: beklenmeyen cevap biçimi");

    const forms = (data as FormItem[]).toSorted((a, b) => a.sort_order - b.sort_order);
    const parts: string[] = [`# ${FORMS_SOURCE.title}`];

    for (const [category, label] of Object.entries(FORM_CATEGORIES)) {
        const items = forms.filter((f) => f.category === category);
        if (items.length === 0) continue;
        parts.push(`## ${label}`);
        parts.push(
            items
                .map((f) => {
                    const link = new URL(f.file_url, SITE_BASE).href;
                    const desc = f.description_tr ? ` — ${f.description_tr}` : "";
                    return `- ${f.title_tr}${desc} İndirme bağlantısı: ${link}`;
                })
                .join("\n"),
        );
    }

    return {
        source: `ceng:${FORMS_SOURCE.slug}`,
        title: FORMS_SOURCE.title,
        url: new URL(FORMS_SOURCE.path, SITE_BASE).href,
        text: parts.join("\n\n"),
        files: [],
    };
}

export async function crawlSite(): Promise<{ docs: CrawledDoc[]; errors: string[]; staff: StaffInfo[] }> {
    const docs: CrawledDoc[] = [];
    const errors: string[] = [];
    // PAGES sırasında Akademik Personel, Danışman sayfasından önce gelmeli (güncel unvanlar için)
    const people: People = { bySurname: new Map(), names: [], staff: [] };

    for (const page of PAGES) {
        try {
            docs.push(await fetchPage(page, people));
        } catch (err) {
            errors.push(err instanceof Error ? err.message : String(err));
        }
        await sleep(REQUEST_DELAY_MS);
    }
    if (people.names.length > 0) docs.push(staffListDoc(people.names));

    try {
        docs.push(await fetchForms());
    } catch (err) {
        errors.push(err instanceof Error ? err.message : String(err));
    }

    return { docs, errors, staff: people.staff };
}