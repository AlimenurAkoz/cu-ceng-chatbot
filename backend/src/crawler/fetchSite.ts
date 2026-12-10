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

function contentToText(raw: string): string {
    const trimmed = raw.trim();
    if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
        try {
            return flatten(JSON.parse(trimmed));
        } catch {
            // JSON değil, düz metin olarak devam et
        }
    }
    return stripHtml(trimmed);
}

function collectFiles(raw: string): string[] {
    return [...raw.matchAll(FILE_LINK)].map((m) => new URL(m[0], SITE_BASE).href);
}

async function fetchPage(page: PageSource): Promise<CrawledDoc> {
    const data = await getJson(`/api/department-info/${page.slug}`);
    if (!Array.isArray(data)) throw new Error(`${page.slug}: beklenmeyen cevap biçimi`);

    const sections = (data as Section[]).toSorted((a, b) => a.sort_order - b.sort_order);
    const parts: string[] = [`# ${page.title}`];
    const files: string[] = [];

    for (const section of sections) {
        const raw = section.content_tr ?? "";
        const body = raw ? contentToText(raw) : "";
        const heading = section.title_tr?.trim();
        if (heading) parts.push(`## ${heading}`);
        if (body) parts.push(body);
        files.push(...collectFiles(raw));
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

export async function crawlSite(): Promise<{ docs: CrawledDoc[]; errors: string[] }> {
    const docs: CrawledDoc[] = [];
    const errors: string[] = [];

    for (const page of PAGES) {
        try {
            docs.push(await fetchPage(page));
        } catch (err) {
            errors.push(err instanceof Error ? err.message : String(err));
        }
        await sleep(REQUEST_DELAY_MS);
    }

    try {
        docs.push(await fetchForms());
    } catch (err) {
        errors.push(err instanceof Error ? err.message : String(err));
    }

    return { docs, errors };
}