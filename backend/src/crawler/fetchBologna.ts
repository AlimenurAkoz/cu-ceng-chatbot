import { load, type CheerioAPI } from "cheerio";
import { BOLOGNA_BASE, GENERAL_PAGES, PROGRAM_NAME, PROGRAM_UNIT_ID, type GeneralPage } from "./bolognaSources.js";
import { sleep, type CrawledDoc } from "./fetchSite.js";
import { REQUEST_DELAY_MS, USER_AGENT } from "./sources.js";

const COURSES_URL = new URL(`progCourses.aspx?lang=tr&curSunit=${PROGRAM_UNIT_ID}`, BOLOGNA_BASE).href;
const courseUrl = (id: string) => new URL(`progCourseDetails.aspx?curCourse=${id}&lang=tr`, BOLOGNA_BASE).href;
const pageUrl = (id: number) => new URL(`dynConPage.aspx?curPageId=${id}&lang=tr`, BOLOGNA_BASE).href;

interface Course {
    kind: "course";
    code: string;
    name: string;
    hours: string;   // T+U+L
    type: string;    // Zorunlu / Seçmeli
    ects: string;
    target: string | undefined; // postback hedefi (detay butonu)
}

interface Group {
    kind: "group";
    code: string;
    name: string;
    ects: string;
    pick: string;    // gruptan seçilecek ders sayısı
    courses: Course[];
}

interface Semester {
    no: number;
    items: (Course | Group)[];
    totalEcts: string;
}

/** "Konuya göre ders" sorularını kodla süzmek için ders kataloğu (data/crawled/dersler.json) */
export interface CourseInfo {
    code: string;
    name: string;
    semester: number;
    type: string;                // Zorunlu / Seçmeli
    ects: string;
    group: string | undefined;   // dersin bulunduğu seçmeli grup
    url: string;                 // Bologna ders sayfası (bulunamazsa yarıyıl planı)
    aim: string;                 // Dersin amacı
    content: string;             // Dersin içeriği
}

const clean = (s: string) => s.replace(/\s+/g, " ").trim();
const textOf = ($: CheerioAPI, selector: string) => clean($(selector).first().text());

async function getHtml(url: string): Promise<string> {
    const res = await fetch(url, { headers: { "User-Agent": USER_AGENT } });
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
    return res.text();
}

// ---------- Ders planı ----------

function parseCourseList($: CheerioAPI): { curriculum: string; semesters: Semester[] } {
    const curriculum = textOf($, "#cmbYillar option[selected]");
    const semesters: Semester[] = [];
    let lastGroup: Group | undefined;

    $("#grdBolognaDersler tr").each((_, tr) => {
        const row = $(tr);
        const cell = (prefix: string) =>
            clean(row.find(`[id^="grdBolognaDersler_${prefix}_"]`).first().text());

        const name = cell("lblDersAd");
        const semesterMatch = /^(\d+)\.\s*Yarıyıl Ders Planı$/.exec(name);
        if (semesterMatch) {
            semesters.push({ no: Number(semesterMatch[1]), items: [], totalEcts: "" });
            lastGroup = undefined;
            return;
        }

        const current = semesters.at(-1);
        if (!current) return;
        if (cell("Label5") === "Toplam AKTS") {
            current.totalEcts = cell("lblAKTS");
            return;
        }

        const code = cell("btnDersKod") || cell("lblDersKod");
        if (!code || code === "Ders Kodu") return;

        const href = row.find('[id^="grdBolognaDersler_btnDersAyrinti_"]').attr("href") ?? "";
        const course: Course = {
            kind: "course",
            code,
            name,
            hours: cell("Label3"),
            type: cell("Label5"),
            ects: cell("lblAKTS"),
            target: /__doPostBack\('([^']+)'/.exec(href)?.[1],
        };

        if (row.find('[id^="grdBolognaDersler_pnlExpandCollapse_"]').length > 0) {
            lastGroup = { kind: "group", code, name, ects: course.ects, pick: cell("Label2"), courses: [] };
            current.items.push(lastGroup);
        } else if ((row.attr("class") ?? "").includes("collapse") && lastGroup) {
            lastGroup.courses.push(course);
        } else {
            lastGroup = undefined;
            current.items.push(course);
        }
    });

    return { curriculum, semesters };
}

const formatCourse = (c: Course) => `${c.code} ${c.name} (${c.type}, T+U+L: ${c.hours}, ${c.ects} AKTS)`;

function semesterDoc(curriculum: string, s: Semester): CrawledDoc {
    const title = `${PROGRAM_NAME} Ders Planı - ${s.no}. Yarıyıl`;
    const lines: string[] = [];

    for (const item of s.items) {
        if (item.kind === "course") {
            lines.push(`- ${formatCourse(item)}`);
            continue;
        }
        const pick = item.pick ? `bu gruptan ${item.pick} ders seçilir, ` : "";
        lines.push(`- ${item.code} ${item.name}: seçmeli ders grubu, ${pick}${item.ects} AKTS.`);
        if (item.courses.length > 0) {
            lines.push(`  Gruptaki dersler:`);
            lines.push(...item.courses.map((c) => `  - ${formatCourse(c)}`));
        }
    }

    return {
        source: `bologna:plan-${s.no}`,
        title,
        url: `${COURSES_URL}#yariyil-${s.no}`,
        text: [
            `# ${title}`,
            `Müfredat: ${curriculum}`,
            lines.join("\n"),
            s.totalEcts ? `${s.no}. yarıyıl toplam AKTS: ${s.totalEcts}` : "",
        ].filter(Boolean).join("\n\n"),
        files: [],
    };
}

// ---------- Ders detayları ----------

function formFields($: CheerioAPI): URLSearchParams {
    const form = new URLSearchParams();
    $("input[type=hidden]").each((_, el) => {
        const name = $(el).attr("name");
        if (name) form.set(name, $(el).attr("value") ?? "");
    });
    const year = $("#cmbYillar option[selected]").attr("value");
    if (year) form.set("cmbYillar", year);
    return form;
}

/** Detay butonuna basılmış gibi formu gönderir, yönlendirme adresinden ders kimliğini alır. */
async function resolveCourseId(fields: URLSearchParams, target: string, cookie: string): Promise<string> {
    const body = new URLSearchParams(fields);
    body.set("__EVENTTARGET", target);
    body.set("__EVENTARGUMENT", "");

    const res = await fetch(COURSES_URL, {
        method: "POST",
        redirect: "manual",
        headers: {
            "User-Agent": USER_AGENT,
            "Content-Type": "application/x-www-form-urlencoded",
            Cookie: cookie,
        },
        body,
    });
    const location = res.headers.get("location") ?? "";
    const raw = await res.text();
    const id = /curCourse=(\d+)/.exec(location + raw)?.[1];
    if (!id) throw new Error(`${target}: ders kimliği alınamadı (HTTP ${res.status})`);
    return id;
}

const DETAIL_FIELDS: [key: string, label: string][] = [
    ["DIL", "Dersin dili"],
    ["OGRETIM_SEKLI", "Öğretim şekli"],
    ["DERS_ONKOSUL", "Ön koşulları"],
    ["AMAC", "Dersin amacı"],
    ["ICERIK", "Dersin içeriği"],
    ["YONTEMTEKNIK", "Yöntem ve teknikler"],
    ["KAYNAKLAR", "Bilgi paketindeki kaynaklar (güncel olmayabilir)"],
    ["DERS_NOTU", "Bilgi paketindeki ders notları (güncel olmayabilir)"],
];
const CONTENT_FIELDS = ["AMAC", "ICERIK", "KAYNAKLAR", "DERS_NOTU"];
/** Gömülü Google Haritası'ndan metne sızan satırlar */
const MAP_JUNK = /^(Harita verileri.*|Kullanım Şartları|Harita|Uydu)$/;

/** Alanın metnini satır satır döndürür (<br> ile ayrılmış değerler ayrı satır olur). */
function fieldLines($: CheerioAPI, selector: string): string[] {
    return $(selector).first().text().split("\n").map(clean).filter(Boolean);
}

/** Bilgi paketi boşsa undefined döner (ders sadece ders planında kalır). */
function courseDoc($: CheerioAPI, course: Course, semesterNo: number, id: string): CrawledDoc | undefined {
    $("br").replaceWith("\n");
    const cells = $("#grdDers tr").eq(1).find("td").map((_, td) => clean($(td).text())).get();
    const credit = cells[4] ?? "";
    const title = `${course.code} ${course.name} Dersi`;

    const values = new Map<string, string[]>();
    const info = DETAIL_FIELDS.flatMap(([key, label]) => {
        const lines = fieldLines($, `#dlDers_${key}Label_0`);
        if (lines.length === 0) return [];
        values.set(key, lines);
        return lines.length === 1
            ? [`${label}: ${lines[0]}`]
            : [`${label}:\n${lines.map((l) => `- ${l}`).join("\n")}`];
    });

    const assessment = $('[id^="grd_degerlendirme_lblCalismaTip_"]').map((_, el) => {
        const idx = ($(el).attr("id") ?? "").split("_").pop();
        const count = textOf($, `#grd_degerlendirme_lblDS_Sayi_${idx}`);
        const share = textOf($, `#grd_degerlendirme_lblDS_Katki_${idx}`);
        return `- ${clean($(el).text())}: ${count} adet, katkı payı %${share}`;
    }).get();

    const outcomes = $("#grdOgrenmeCiktilari tr").slice(1)
        .map((_, tr) => clean($(tr).find("td").eq(1).text()))
        .get()
        .filter(Boolean)
        .map((t) => `- ${t}`);

    const topics = $('[id^="grdDersKonu_Label1_"]').map((_, el) => {
        const idx = Number(($(el).attr("id") ?? "").split("_").pop());
        const topic = clean($(el).text());
        return topic ? `- ${idx + 1}. hafta: ${topic}` : "";
    }).get().filter(Boolean);

    const hasContent =
        CONTENT_FIELDS.some((key) => values.has(key)) || assessment.length > 0 || topics.length > 0;
    if (!hasContent) return undefined;

    const sections = [
        `# ${title}`,
        `${PROGRAM_NAME} programı, ${semesterNo}. yarıyıl, ${course.type} ders. ` +
            `T+U+L: ${course.hours}${credit ? `, ${credit} kredi` : ""}, ${course.ects} AKTS.`,
        info.join("\n"),
        assessment.length ? `## Değerlendirme\n${assessment.join("\n")}` : "",
        outcomes.length ? `## Öğrenme çıktıları\n${outcomes.join("\n")}` : "",
        topics.length ? `## Haftalık konular\n${topics.join("\n")}` : "",
    ];

    return {
        source: `bologna:ders-${course.code}`,
        title,
        url: courseUrl(id),
        text: sections.filter(Boolean).join("\n\n"),
        files: [],
    };
}

// ---------- Genel sayfalar ----------

function nodeToText($: CheerioAPI, selector: string): string {
    const el = $(selector).first();
    el.find("script, style, noscript, iframe, .aspNetHidden, #lblUrl").remove();
    el.find("br").replaceWith("\n");
    el.find("li").each((_, li) => { $(li).prepend("- "); });
    el.find("td, th").each((_, td) => { $(td).append(" | "); });
    el.find("p, div, li, tr, table, h1, h2, h3, h4, h5, h6").each((_, b) => { $(b).append("\n"); });

    return el.text()
        .split("\n")
        .map((line) => line.replace(/[ \t\u00a0]+/g, " ").replace(/\s*\|\s*$/, "").trim())
        .filter((line) => !MAP_JUNK.test(line))
        .join("\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim();
}

async function generalDoc(page: GeneralPage): Promise<CrawledDoc> {
    const url = pageUrl(page.id);
    const $ = load(await getHtml(url));
    const body = nodeToText($, $("form").length > 0 ? "form" : "body");
    if (body.length < 50) throw new Error(`${url}: içerik çok kısa (${body.length} karakter)`);

    const title = `Üniversite Geneli - ${page.title}`;
    return { source: `bologna:sayfa-${page.id}`, title, url, text: `# ${title}\n\n${body}`, files: [] };
}

// ---------- Ana akış ----------

const RETRY_DELAY_MS = 3000;

/** Hata mesajına, varsa alttaki nedeni de ekler ("terminated" gibi kısa mesajları anlaşılır yapar) */
function errorText(err: unknown): string {
    if (!(err instanceof Error)) return String(err);
    const cause = err.cause instanceof Error ? ` (${err.cause.message})` : "";
    return `${err.message}${cause}`;
}

/** Geçici ağ hatalarında 3 sn bekleyip bir kez daha dener */
async function withRetry<T>(fn: () => Promise<T>): Promise<T> {
    try {
        return await fn();
    } catch {
        await sleep(RETRY_DELAY_MS);
        return fn();
    }
}

export async function crawlBologna(): Promise<{
    docs: CrawledDoc[];
    errors: string[];
    skipped: string[];
    catalog: CourseInfo[];
}> {
    const docs: CrawledDoc[] = [];
    const catalog: CourseInfo[] = [];
    const errors: string[] = [];
    const skipped: string[] = [];

    try {
        const listRes = await withRetry(() => fetch(COURSES_URL, { headers: { "User-Agent": USER_AGENT } }));
        if (!listRes.ok) throw new Error(`${COURSES_URL}: HTTP ${listRes.status}`);
        const cookie = listRes.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
        const $list = load(await listRes.text());

        const { curriculum, semesters } = parseCourseList($list);
        if (semesters.length === 0) throw new Error("Ders planı ayrıştırılamadı");
        docs.push(...semesters.map((s) => semesterDoc(curriculum, s)));

        const fields = formFields($list);
        const courses = semesters.flatMap((s) =>
            s.items
                .flatMap((item): { course: Course; group: string | undefined }[] =>
                    item.kind === "group"
                        ? item.courses.map((course) => ({ course, group: item.name }))
                        : [{ course: item, group: undefined }],
                )
                .map((x) => ({ ...x, semesterNo: s.no })),
        );

        for (const { course, group, semesterNo } of courses) {
            // Bilgi paketi boş ya da okunamayan dersler de katalogda yer alır (ders planındaki bilgileriyle)
            const entry: CourseInfo = {
                code: course.code,
                name: course.name,
                semester: semesterNo,
                type: course.type,
                ects: course.ects,
                group,
                url: `${COURSES_URL}#yariyil-${semesterNo}`,
                aim: "",
                content: "",
            };
            catalog.push(entry);
            const target = course.target;
            if (!target) continue;
            try {
                const id = await withRetry(() => resolveCourseId(fields, target, cookie));
                await sleep(REQUEST_DELAY_MS);
                const html = await withRetry(() => getHtml(courseUrl(id)));
                const $ = load(html);
                const doc = courseDoc($, course, semesterNo, id);
                entry.url = courseUrl(id);
                entry.aim = fieldLines($, "#dlDers_AMACLabel_0").join(" ");
                entry.content = fieldLines($, "#dlDers_ICERIKLabel_0").join(" ");
                if (doc) docs.push(doc);
                else skipped.push(course.code);
            } catch (err) {
                errors.push(`Ders ${course.code}: ${errorText(err)}`);
            }
            await sleep(REQUEST_DELAY_MS);
        }
    } catch (err) {
        errors.push(`Ders listesi: ${errorText(err)}`);
    }

    for (const page of GENERAL_PAGES) {
        try {
            docs.push(await withRetry(() => generalDoc(page)));
        } catch (err) {
            errors.push(`Genel sayfa ${page.id} (${page.title}): ${errorText(err)}`);
        }
        await sleep(REQUEST_DELAY_MS);
    }

    return { docs, errors, skipped, catalog };
}